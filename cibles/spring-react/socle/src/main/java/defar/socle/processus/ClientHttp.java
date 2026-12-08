package defar.socle.processus;

import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.function.Function;

import defar.socle.json.ErreurJson;
import defar.socle.json.Json;
import defar.socle.json.Nombres;
import defar.socle.primitives.Reponses;
import defar.socle.primitives.RequeteSortante;

/**
 * Client HTTP des appels sortants, en production seulement (docs/execution.md, « Tentatives et issues ») : à
 * l'essai, il n'est jamais instancié. Une tentative est bornée par le délai du service (durée <b>totale</b> :
 * jeton, requête, lecture du corps) ; les redirections ne sont pas suivies ; le corps n'est lu que pour une
 * réponse 2xx, borné à 1 Mo. En-têtes : {@code Content-Type: application/json} s'il y a un corps,
 * {@code Idempotency-Key}, et l'authentification du service ({@code bearer}, {@code basic}, {@code apiKey},
 * {@code oauth2ClientCredentials} avec un jeton gardé en mémoire et renouvelé 60 s avant son expiration).
 * Aucun en-tête ni secret n'est journalisé.
 */
final class ClientHttp {

    /** Résultat d'une tentative : la forme lue par {@link Reponses#categorie}. */
    record Tentative(Map<String, Object> resultat, String categorie) {
    }

    private record Jeton(String valeur, long expireA) {
    }

    /**
     * Point de jeton en erreur : son statut, ou « injoignable » (à distinguer d'un jeton, qui est aussi un texte),
     * et un motif facultatif (sans valeur de secret).
     */
    private record EchecDuJeton(Object valeur, String message) {

        EchecDuJeton(Object valeur) {
            this(valeur, null);
        }
    }

    private final HttpClient client;
    private final Function<String, String> configuration;
    private final Map<String, Jeton> jetons = new ConcurrentHashMap<>();

    ClientHttp(Function<String, String> configuration) {
        this.configuration = configuration;
        this.client = HttpClient.newBuilder().followRedirects(HttpClient.Redirect.NEVER).connectTimeout(Duration.ofSeconds(60)).build();
    }

    private String config(Map<String, Object> service, String cle) {
        String valeur = configuration.apply(service.get("config") + "__" + cle);
        return valeur == null || valeur.isEmpty() ? null : valeur;
    }

    /** Une tentative d'un appel pris en cours : requête, puis catégorie du résultat (renouvellement du jeton compris). */
    Tentative tenter(Map<String, Object> service, Appels.Appel appel) {
        long fin = System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(Appels.delai(service));
        boolean oauth2 = "oauth2ClientCredentials".equals(Workflows.objet(service.get("auth")).get("kind"));
        Map<String, Object> resultat = envoyer(service, appel, fin, false);
        String categorie = Reponses.categorie(resultat, oauth2, false);
        if ("renouveler".equals(categorie)) {
            jetons.remove((String) service.get("id"));
            resultat = envoyer(service, appel, fin, true);
            categorie = Reponses.categorie(resultat, oauth2, true);
        }
        return new Tentative(resultat, categorie);
    }

    private static long reste(long fin) {
        return TimeUnit.NANOSECONDS.toMillis(fin - System.nanoTime());
    }

    private Map<String, Object> envoyer(Map<String, Object> service, Appels.Appel appel, long fin, boolean renouvele) {
        Map<String, Object> resultat = new LinkedHashMap<>();
        String base = config(service, "URL");
        if (base == null) {
            resultat.put("reseau", true);
            resultat.put("message", "adresse du service absente");
            return resultat;
        }
        URI adresse;
        try {
            adresse = URI.create(RequeteSortante.joindre(base, appel.chemin()));
        } catch (IllegalArgumentException e) {
            resultat.put("reseau", true);
            resultat.put("message", "adresse invalide");
            return resultat;
        }
        if (!"https".equalsIgnoreCase(adresse.getScheme()) && !"oui".equals(config(service, "HTTP_ADMIS"))) {
            resultat.put("reseau", true);
            resultat.put("message", "https exigé (" + service.get("config") + "__HTTP_ADMIS=oui pour admettre http)");
            return resultat;
        }
        // Requête construite à part : le JDK refuse une valeur d'en-tête à caractère de contrôle (secret terminé par
        // \r d'un fichier .env) ou une adresse sans hôte en citant la valeur ; ce message n'est jamais repris.
        HttpRequest.Builder requete;
        String enCours = "adresse du service (" + service.get("config") + "__URL)";
        try {
            requete = HttpRequest.newBuilder(adresse);
            enCours = "en-tête Idempotency-Key";
            requete.header("Idempotency-Key", appel.cle()).header("Accept", "application/json");
            Map<String, Object> auth = Workflows.objet(service.get("auth"));
            String genre = String.valueOf(auth.getOrDefault("kind", "none"));
            switch (genre) {
                case "bearer" -> {
                    enCours = "en-tête d'authentification (" + service.get("config") + "__JETON)";
                    requete.header("Authorization", "Bearer " + config(service, "JETON"));
                }
                case "basic" -> {
                    enCours = "en-tête d'authentification (" + service.get("config") + "__UTILISATEUR, __MOT_DE_PASSE)";
                    requete.header("Authorization", "Basic " + Base64.getEncoder().encodeToString(
                            (config(service, "UTILISATEUR") + ":" + config(service, "MOT_DE_PASSE")).getBytes(StandardCharsets.UTF_8)));
                }
                case "apiKey" -> {
                    enCours = "en-tête d'authentification " + auth.get("header") + " (" + service.get("config") + "__CLE)";
                    requete.header(String.valueOf(auth.get("header")), String.valueOf(config(service, "CLE")));
                }
                case "oauth2ClientCredentials" -> {
                    Object jeton = jeton(service, auth, fin);
                    if (jeton instanceof EchecDuJeton echec) {
                        resultat.put("jeton", echec.valeur());
                        if (echec.message() != null) {
                            resultat.put("message", echec.message());
                        }
                        return resultat;
                    }
                    enCours = "en-tête d'authentification (jeton rendu par le point de jeton)";
                    requete.header("Authorization", "Bearer " + jeton);
                }
                default -> {
                }
            }
            enCours = "méthode " + appel.methode();
            if (appel.corps() != null) {
                requete.header("Content-Type", "application/json");
                requete.method(appel.methode(), HttpRequest.BodyPublishers.ofString(Json.ecrire(appel.corps()), StandardCharsets.UTF_8));
            } else {
                requete.method(appel.methode(), HttpRequest.BodyPublishers.noBody());
            }
        } catch (IllegalArgumentException e) {
            resultat.clear();
            resultat.put("reseau", true);
            resultat.put("message", enCours + " invalide : rien n'est envoyé");
            return resultat;
        }
        long ms = reste(fin);
        if (ms <= 0) {
            resultat.put("timeout", true);
            return resultat;
        }
        requete.timeout(Duration.ofMillis(ms));
        try {
            HttpResponse<InputStream> reponse = client.sendAsync(requete.build(), HttpResponse.BodyHandlers.ofInputStream()).get(ms, TimeUnit.MILLISECONDS);
            int statut = reponse.statusCode();
            resultat.put("status", statut);
            try (InputStream flux = reponse.body()) {
                if (statut >= 200 && statut < 300) {
                    lireLeCorps(flux, fin, resultat);
                }
            }
        } catch (TimeoutException e) {
            resultat.clear();
            resultat.put("timeout", true);
        } catch (java.net.http.HttpTimeoutException e) {
            resultat.clear();
            resultat.put("timeout", true);
        } catch (ExecutionException e) {
            resultat.clear();
            if (e.getCause() instanceof java.net.http.HttpTimeoutException) {
                resultat.put("timeout", true);
            } else {
                resultat.put("reseau", true);
                resultat.put("message", e.getCause() == null ? "erreur" : e.getCause().getClass().getSimpleName());
            }
        } catch (IOException e) {
            resultat.clear();
            resultat.put("reseau", true);
            resultat.put("message", e.getClass().getSimpleName());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            resultat.clear();
            resultat.put("reseau", true);
            resultat.put("message", "interrompu");
        }
        return resultat;
    }

    /** Lit le corps d'une réponse 2xx, borné à 1 Mo et au délai restant ; illisible ou trop gros, il est marqué. */
    private static void lireLeCorps(InputStream flux, long fin, Map<String, Object> resultat) throws IOException {
        byte[] lu;
        try {
            lu = java.util.concurrent.CompletableFuture.supplyAsync(() -> {
                try {
                    return flux.readNBytes(Reponses.TAILLE_MAX_REPONSE + 1);
                } catch (IOException e) {
                    throw new java.io.UncheckedIOException(e);
                }
            }).get(Math.max(1, reste(fin)), TimeUnit.MILLISECONDS);
        } catch (TimeoutException e) {
            flux.close();
            resultat.clear();
            resultat.put("timeout", true);
            return;
        } catch (ExecutionException | InterruptedException e) {
            if (e instanceof InterruptedException) {
                Thread.currentThread().interrupt();
            }
            resultat.clear();
            resultat.put("reseau", true);
            resultat.put("message", "lecture du corps interrompue");
            return;
        }
        if (lu.length > Reponses.TAILLE_MAX_REPONSE) {
            resultat.put("tropGros", true);
            return;
        }
        if (lu.length == 0) {
            return; // sans corps : les champs du résultat seront null
        }
        try {
            resultat.put("body", Json.lire(new String(lu, StandardCharsets.UTF_8)));
        } catch (ErreurJson e) {
            resultat.put("illisible", true);
        }
    }

    /**
     * Jeton OAuth 2 (client credentials) : gardé jusqu'à 60 s avant son expiration ; sans {@code expires_in}, il
     * n'est pas gardé. Rend le jeton (texte), ou un {@link EchecDuJeton} : statut du point de jeton en erreur, ou « injoignable ».
     */
    private Object jeton(Map<String, Object> service, Map<String, Object> auth, long fin) {
        String cleCache = (String) service.get("id");
        Jeton garde = jetons.get(cleCache);
        if (garde != null && System.currentTimeMillis() < garde.expireA()) {
            return garde.valeur();
        }
        String url = config(service, "JETON_URL");
        if (url == null) {
            url = auth.get("tokenUrl") instanceof String t ? t : null;
        }
        if (url == null) {
            return new EchecDuJeton("injoignable");
        }
        if (!url.regionMatches(true, 0, "https:", 0, 6) && !"oui".equals(config(service, "HTTP_ADMIS"))) {
            // Le secret du client ne part jamais en clair (conception, 8.6 : https exigé en production).
            return new EchecDuJeton("injoignable", "https exigé pour le point de jeton (" + service.get("config") + "__HTTP_ADMIS=oui pour admettre http)");
        }
        String id = config(service, "CLIENT_ID");
        String secret = config(service, "CLIENT_SECRET");
        boolean parCorps = "client_secret_post".equals(config(service, "METHODE"));
        StringBuilder corps = new StringBuilder("grant_type=client_credentials");
        String portee = config(service, "PORTEE");
        if (portee != null) {
            corps.append("&scope=").append(URLEncoder.encode(portee, StandardCharsets.UTF_8));
        }
        HttpRequest.Builder requete;
        try {
            requete = HttpRequest.newBuilder(URI.create(url)).header("Content-Type", "application/x-www-form-urlencoded").header("Accept", "application/json");
        } catch (IllegalArgumentException e) {
            return new EchecDuJeton("injoignable");
        }
        if (parCorps) {
            corps.append("&client_id=").append(URLEncoder.encode(String.valueOf(id), StandardCharsets.UTF_8))
                    .append("&client_secret=").append(URLEncoder.encode(String.valueOf(secret), StandardCharsets.UTF_8));
        } else {
            requete.header("Authorization", "Basic " + Base64.getEncoder().encodeToString((URLEncoder.encode(String.valueOf(id), StandardCharsets.UTF_8)
                    + ":" + URLEncoder.encode(String.valueOf(secret), StandardCharsets.UTF_8)).getBytes(StandardCharsets.UTF_8)));
        }
        long ms = reste(fin);
        if (ms <= 0) {
            return new EchecDuJeton("injoignable");
        }
        try {
            HttpResponse<String> reponse = client.sendAsync(requete.POST(HttpRequest.BodyPublishers.ofString(corps.toString())).timeout(Duration.ofMillis(ms)).build(),
                    HttpResponse.BodyHandlers.ofString()).get(ms, TimeUnit.MILLISECONDS);
            if (reponse.statusCode() < 200 || reponse.statusCode() >= 300) {
                return new EchecDuJeton(reponse.statusCode());
            }
            Object lu = Json.lire(reponse.body());
            if (!(lu instanceof Map<?, ?> jeton) || !(jeton.get("access_token") instanceof String valeur)) {
                return new EchecDuJeton(502);
            }
            if (Nombres.decimal(jeton.get("expires_in")) != null) {
                long duree = Nombres.decimal(jeton.get("expires_in")).longValue();
                jetons.put(cleCache, new Jeton(valeur, System.currentTimeMillis() + (duree - 60) * 1000));
            }
            return valeur;
        } catch (ErreurJson e) {
            return new EchecDuJeton(502);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return new EchecDuJeton("injoignable");
        } catch (ExecutionException | TimeoutException e) {
            return new EchecDuJeton("injoignable");
        }
    }
}
