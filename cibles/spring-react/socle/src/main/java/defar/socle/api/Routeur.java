package defar.socle.api;

import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import defar.socle.donnees.Magasin;
import defar.socle.donnees.Requete;
import defar.socle.expressions.Temps;
import defar.socle.json.Blancs;
import defar.socle.json.ErreurJson;
import defar.socle.json.Json;
import defar.socle.modele.ApiDeclaree;
import defar.socle.modele.Entite;
import defar.socle.modele.JeuDeDonnees;
import defar.socle.modele.Modele;
import defar.socle.modele.PartieAImplementer;
import defar.socle.modele.Ressources;
import defar.socle.moteur.Agregation;
import defar.socle.moteur.Cles;
import defar.socle.moteur.Exports;
import defar.socle.moteur.Moteur;
import defar.socle.moteur.ParametresDeListe;
import defar.socle.moteur.Probleme;
import defar.socle.moteur.Processus;
import defar.socle.moteur.Session;
import defar.socle.moteur.Vue;
import defar.socle.processus.JeuEtSimulations;

/**
 * API du socle, conforme à docs/contrat-api.md. C'est un routeur pur, portage de
 * {@code src/execution/api.js} : {@link #traiter} ne sait rien de HTTP ; {@link ControleurApi} n'en est
 * que l'habillage.
 */
public final class Routeur {

    private static final Logger JOURNAL = LoggerFactory.getLogger(Routeur.class);
    private static final String TOUTES = "*";

    private final Moteur moteur;
    private final Modele modele;
    private final Meta meta;
    private final List<Route> routes = new ArrayList<>();

    /**
     * Requête reçue.
     *
     * @param methode     méthode HTTP
     * @param chemin      chemin, tel qu'il est écrit dans l'adresse (segments encodés)
     * @param requete     paramètres de l'adresse
     * @param corps       corps JSON déjà lu, ou {@code null}
     * @param identifiant utilisateur authentifié (identifiant de connexion, ou nom d'un persona à l'essai), ou {@code null}
     */
    public record Appel(String methode, String chemin, Map<String, String> requete, Object corps, String identifiant) {
    }

    /** Ce que reçoit le traitement d'une route. */
    private record Contexte(String methode, Map<String, String> p, Session session, Map<String, String> requete, Object corps) {

        String ref() {
            return p.get("module") + ":" + p.get("entite");
        }
    }

    private record Route(String methode, String[] segments, Function<Contexte, Reponse> traitement, boolean anonyme) {

        boolean sert(String[] chemin) {
            if (segments.length != chemin.length) {
                return false;
            }
            for (int i = 0; i < segments.length; i++) {
                if (!segments[i].startsWith(":") && !segments[i].equals(chemin[i])) {
                    return false;
                }
            }
            return true;
        }

        long litteraux() {
            return Arrays.stream(segments).filter(s -> !s.startsWith(":")).count();
        }
    }

    /**
     * @param oidc ce qu'une interface doit savoir pour ouvrir une session en production
     *             ({@code issuer}, {@code clientId}, {@code scope})
     */
    public Routeur(Moteur moteur, Map<String, Object> oidc) {
        this.moteur = moteur;
        this.modele = moteur.modele();
        this.meta = new Meta(moteur, oidc);
        declarerLesRoutes();
    }

    private void route(String methode, String motif, Function<Contexte, Reponse> traitement) {
        routes.add(new Route(methode, motif.split("/"), traitement, false));
    }

    private void anonyme(String methode, String motif, Function<Contexte, Reponse> traitement) {
        routes.add(new Route(methode, motif.split("/"), traitement, true));
    }

    /** Route du mode essai : anonyme, et inconnue hors de ce mode. */
    private void essai(String methode, String motif, Function<Contexte, Reponse> traitement) {
        anonyme(methode, "essai/" + motif, c -> {
            if (!moteur.modeEssai()) {
                throw Probleme.introuvable("le mode essai n'est pas actif");
            }
            return traitement.apply(c);
        });
    }

    private void declarerLesRoutes() {
        anonyme("GET", "meta/public", c -> Reponse.ok(meta.publique()));
        route("GET", "meta/session", c -> Reponse.ok(moteur.transaction(() -> meta.session(c.session()))));
        route("GET", "meta/app", c -> Reponse.ok(meta.application(c.session())));
        // Logo et police du système de design (docs/contrat-api.md, « Métadonnées ») : anonyme, comme meta/public qui les
        // cite ; ne sert que les ressources citées par designSystem, jamais un gabarit ni un fichier d'essai (404).
        anonyme("GET", "meta/assets/:empreinte", c -> {
            String empreinte = c.p().get("empreinte");
            String type = moteur.ressourcesDuTheme().get(empreinte);
            if (type == null) {
                throw Probleme.introuvable("aucune ressource du système de design n'a l'empreinte « " + empreinte + " »");
            }
            Ressources.Ressource r = moteur.ressources().ressource(empreinte);
            if (r == null) {
                throw new IllegalStateException("ressource du système de design absente des ressources reçues avec le modèle (" + empreinte + ")");
            }
            return new Reponse(200, null, type, r.octets(), empreinte + "." + r.extension(), "public, max-age=31536000, immutable");
        });
        route("GET", "openapi.json", c -> Reponse.ok(openApi(c.session())));

        route("GET", "data/:module/:entite", c -> Reponse.ok(moteur.lecture().lister(c.session(), entite(c), parametresDeListe(c.requete()))));
        route("POST", "data/:module/:entite", c -> Reponse.de(201, moteur.ecriture().creer(c.session(), entite(c), objet(c.corps()), c.requete().get("transition"))));
        route("GET", "data/:module/:entite/aggregate", c -> {
            String ref = entite(c);
            moteur.agregation().exigerAcces(c.session(), ref);
            return Reponse.ok(moteur.agregation().agreger(c.session(), ref, parametresDAgregat(c.requete())));
        });
        route("GET", "data/:module/:entite/defaults", c -> Reponse.ok(moteur.ecriture().defauts(c.session(), entite(c))));
        route("POST", "data/:module/:entite/validate", c -> Reponse.ok(moteur.ecriture().verifier(c.session(), entite(c), objet(c.corps()), c.requete().get("transition"))));
        route("GET", "data/:module/:entite/:id", c -> Reponse.ok(moteur.lecture().lire(c.session(), entite(c), c.p().get("id"))));
        route("PATCH", "data/:module/:entite/:id", c -> Reponse.ok(moteur.ecriture().modifier(c.session(), entite(c), c.p().get("id"), objet(c.corps()))));
        route("DELETE", "data/:module/:entite/:id", c -> {
            moteur.ecriture().supprimer(c.session(), entite(c), c.p().get("id"));
            return Reponse.sansCorps();
        });
        route("POST", "data/:module/:entite/:id/transitions/:transition",
                c -> Reponse.ok(moteur.transition(c.session(), entite(c), c.p().get("id"), c.p().get("transition"), corpsDeTransition(c.corps()))));
        route("POST", "data/:module/:entite/:id/transitions/:transition/validate",
                c -> Reponse.ok(moteur.verifierTransition(c.session(), entite(c), c.p().get("id"), c.p().get("transition"), corpsDeTransition(c.corps()))));
        // Historique d'un enregistrement (docs/contrat-api.md, « Historique ») : déclaré avant les relations, que
        // _history ne peut pas nommer (un nom de membre commence par une minuscule).
        route("GET", "data/:module/:entite/:id/_history", c -> {
            String ref = entite(c);
            if (!moteur.processus().aUnHistorique(ref)) {
                throw Probleme.introuvable("« " + c.p().get("entite") + " » n'a pas de cycle de vie, donc pas d'historique");
            }
            return Reponse.ok(moteur.processus().historique(c.session(), ref, c.p().get("id"), c.requete().get("page"), c.requete().get("size"),
                    c.requete().get("order"), c.requete().get("kind")));
        });
        // Journal des modifications (docs/contrat-api.md, « Journal des modifications ») : droit history de roles.json.
        route("GET", "data/:module/:entite/:id/_changes", c -> Reponse.ok(moteur.journal().lire(c.session(), entite(c), c.p().get("id"),
                c.requete().get("page"), c.requete().get("size"), c.requete().get("order"), c.requete().get("kind"))));
        route("GET", "data/:module/:entite/_changes", c -> Reponse.ok(moteur.journal().lireDeLEntite(c.session(), entite(c),
                c.requete().get("page"), c.requete().get("size"), c.requete().get("order"), c.requete().get("kind"))));
        // Document d'un enregistrement à la demande (docs/contrat-api.md, « Documents ») : le PDF « non définitif », ou
        // ses valeurs canoniques avec format=values. Le segment _documents ne peut pas être un nom de membre.
        route("GET", "data/:module/:entite/:id/_documents/:nom", c -> {
            // Format contrôlé d'abord : un format inconnu est un 400, quels que soient les droits, et rien n'est rendu.
            String format = c.requete().get("format");
            if (format != null && !"values".equals(format)) {
                throw Probleme.mauvaiseRequete("format admis : values");
            }
            Processus.Document rendu = moteur.processus().documentALaDemande(c.session(), entite(c), c.p().get("id"), c.p().get("nom"), format != null);
            if (format != null) {
                return Reponse.ok(rendu.valeurs());
            }
            return new Reponse(200, null, "application/pdf", rendu.pdf(), rendu.nom(), "no-store");
        });
        route("GET", "data/:module/:entite/:id/:relation",
                c -> Reponse.ok(moteur.lecture().listerLies(c.session(), entite(c), c.p().get("id"), c.p().get("relation"), parametresDeListe(c.requete()))));

        route("POST", "screens/:module/:ecran/validate",
                c -> Reponse.ok(moteur.ecriture().validerEtape(c.session(), c.p().get("module") + ":" + c.p().get("ecran"), c.requete().get("step"), c.corps())));
        route("POST", "screens/:module/:ecran/conditions",
                c -> Reponse.ok(moteur.lecture().conditions(c.session(), c.p().get("module") + ":" + c.p().get("ecran"), c.corps() == null ? Map.of() : c.corps())));

        // Export d'un tableau de l'écran (docs/contrat-api.md, « Export d'un tableau ») : le format d'abord (400), puis l'écran.
        route("GET", "screens/:module/:ecran/export", c -> {
            String format = Exports.format(c.requete().get("format"));
            String ecran = c.p().get("module") + ":" + c.p().get("ecran");
            String tableau = c.requete().get("table");
            ParametresDeListe p = parametresDeListe(c.requete());
            long debut = System.nanoTime();
            Exports.Fichier fichier = moteur.exports().exporter(c.session(), ecran, format, tableau == null || tableau.isEmpty() ? null : tableau, p.filter(), p.q(), p.sort());
            // Trace technique, sans donnée métier : ni filtre, ni recherche, ni valeur (le journal probant viendra, DA-05).
            JOURNAL.info("Export de l'écran {} en {} par {} : {} lignes, {} colonnes, {} ms", ecran, format, c.session().login(), fichier.lignes(), fichier.colonnes(),
                    (System.nanoTime() - debut) / 1_000_000);
            return fichier.valeurs() != null ? Reponse.ok(fichier.valeurs())
                    : new Reponse(200, null, fichier.type(), fichier.octets(), fichier.nom(), "no-store");
        });

        // Paramètres applicatifs (docs/contrat-api.md, « Paramètres applicatifs ») : routes servies seulement si le
        // modèle déclare un paramètre ; sinon le chemin est inconnu (404), comme avant la capacité.
        if (moteur.parametres().presents()) {
            route("GET", "settings", c -> Reponse.ok(moteur.parametres().lister(c.session())));
            route("PUT", "settings/:module/:nom", c -> Reponse.ok(moteur.parametres().modifier(c.session(), c.p().get("module"), c.p().get("nom"), c.corps())));
            route("DELETE", "settings/:module/:nom", c -> Reponse.ok(moteur.parametres().revenirAuDefaut(c.session(), c.p().get("module"), c.p().get("nom"),
                    c.corps() == null ? Map.of() : c.corps())));
            route("GET", "settings/:module/:nom/history",
                    c -> Reponse.ok(paginer(moteur.parametres().historique(c.session(), c.p().get("module"), c.p().get("nom")), c.requete())));
        }

        // Remplacements (docs/contrat-api.md, « Remplacements ») : routes servies seulement si un circuit du modèle les admet.
        if (moteur.processus().avecRemplacements()) {
            route("GET", "replacements", c -> Reponse.ok(moteur.processus().remplacements(c.session(), c.requete())));
            route("POST", "replacements", c -> Reponse.de(201, moteur.processus().declarerRemplacement(c.session(), c.corps())));
            route("GET", "replacements/candidates", c -> Reponse.ok(moteur.processus().candidatsAuRemplacement(c.session(), c.requete())));
            route("POST", "replacements/:id/stop", c -> Reponse.ok(moteur.processus().arreterRemplacement(c.session(), c.p().get("id"))));
        }

        // Reprise de données (docs/contrat-api.md, « Reprise de données ») : routes servies seulement si le modèle déclare
        // une reprise ; sinon le chemin est inconnu (404).
        if (moteur.reprises().presentes()) {
            route("GET", "imports", c -> Reponse.ok(moteur.reprises().lister(c.session())));
            route("POST", "imports/:module/:nom/check",
                    c -> Reponse.de(201, moteur.reprises().controler(c.session(), c.p().get("module"), c.p().get("nom"), fichierDeReprise(c.corps()))));
            route("GET", "imports/:module/:nom/runs", c -> Reponse.ok(moteur.reprises().lots(c.session(), c.p().get("module"), c.p().get("nom"), c.requete())));
            route("GET", "imports/:module/:nom/runs/:lot",
                    c -> Reponse.ok(moteur.reprises().lot(c.session(), c.p().get("module"), c.p().get("nom"), c.p().get("lot"), c.requete())));
            route("POST", "imports/:module/:nom/runs/:lot/apply", c -> Reponse.ok(moteur.reprises().appliquer(c.session(), c.p().get("module"), c.p().get("nom"),
                    c.p().get("lot"), fichierDeReprise(c.corps()), planConfirme(c.corps()))));
            route("GET", "imports/:module/:nom/runs/:lot/report", c -> {
                defar.socle.moteur.Reprises.CompteRendu rendu = moteur.reprises().compteRendu(c.session(), c.p().get("module"), c.p().get("nom"), c.p().get("lot"));
                return new Reponse(200, null, "text/csv; charset=utf-8", rendu.octets(), rendu.nom(), "no-store");
            });
        }

        route("GET", "tasks", c -> {
            List<Map<String, Object>> taches = moteur.processus().taches(c.session());
            // La structure se lit pour les seules tâches servies.
            return Reponse.ok(page(c.requete(), taches.size(), (nombre, debut) -> moteur.processus().avecStructures(c.session(),
                    taches.subList(debut.intValue(), (int) Math.min(debut + nombre, taches.size())))));
        });
        route("GET", "tasks/count", c -> Reponse.ok(Map.of("count", moteur.processus().nombreDeTaches(c.session()))));
        route("GET", "notifications", c -> {
            boolean nonLues = "true".equals(c.requete().get("unread"));
            return Reponse.ok(page(c.requete(), moteur.processus().nombreDeNotifications(c.session(), nonLues),
                    (nombre, debut) -> moteur.processus().notifications(c.session(), nonLues, nombre, debut)));
        });
        route("GET", "notifications/count", c -> Reponse.ok(Map.of("count", moteur.processus().nombreDeNotifications(c.session(), true))));
        route("GET", "notifications/:id", c -> Reponse.ok(moteur.processus().notification(c.session(), c.p().get("id"))));
        route("POST", "notifications/:id/read", c -> {
            moteur.processus().marquerLue(c.session(), c.p().get("id"));
            return Reponse.sansCorps();
        });

        route("POST", "files", c -> Reponse.de(201, moteur.ecriture().deposerFichier(c.session(), objet(c.corps()))));
        // Vérification d'un document figé par son code, ouverte à tout utilisateur connecté (servie si le modèle a des documents).
        if (moteur.processus().avecDocuments()) {
            route("GET", "documents/verification/:code", c -> Reponse.ok(moteur.processus().verifierDocument(c.session(), c.p().get("code"))));
        }
        route("GET", "files/:id", c -> {
            Magasin.Fichier fichier = moteur.lecture().lireFichier(c.session(), c.p().get("id"));
            return new Reponse(200, null, fichier.typeDeContenu(), fichier.contenu(), fichier.nom());
        });

        route(TOUTES, "services/:module/:api", c -> servir(c, "internal"));
        route(TOUTES, "services/:module/:api/:id", c -> servir(c, "internal"));
        route(TOUTES, "external/:version/:module/:api", c -> servir(c, "external"));
        route(TOUTES, "external/:version/:module/:api/:id", c -> servir(c, "external"));

        declarerLeModeEssai();
    }

    // ---------------------------------------------------------------- lecture des requêtes

    private String entite(Contexte c) {
        return moteur.entite(c.ref()).ref();
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> objet(Object corps) {
        if (!(corps instanceof Map<?, ?>)) {
            throw Probleme.mauvaiseRequete("le corps de la requête est un objet JSON");
        }
        return (Map<String, Object>) corps;
    }

    private static Map<String, Object> corpsFacultatif(Object corps) {
        return corps == null ? Map.of() : objet(corps);
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> corpsDeTransition(Object corps) {
        if (corps != null && !(corps instanceof Map<?, ?>)) {
            throw Probleme.mauvaiseRequete("le corps d'une transition est un objet { values, _version }");
        }
        return corps == null ? Map.of() : (Map<String, Object>) corps;
    }

    private static List<String> liste(String valeur) {
        return valeur == null || valeur.isEmpty() ? List.of() : Arrays.stream(valeur.split(",")).map(Blancs::sansBlancsAutour).filter(x -> !x.isEmpty()).toList();
    }

    /** Paramètres d'un agrégat lus dans la requête (docs/contrat-api.md, « Agrégat »). */
    private static Agregation.Parametres parametresDAgregat(Map<String, String> requete) {
        Object filtre = lireFiltre(requete.get("filter"));
        return new Agregation.Parametres(requete.get("source"), colonnes(requete.get("group")), colonnes(requete.get("measure")), colonnes(requete.get("sort")),
                requete.get("limit"), filtre);
    }

    /**
     * Paramètre {@code filter} lu (docs/contrat-api.md, « Lecture du paramètre filter ») : JSON illisible, ou
     * chaîne (clé ou valeur) qui contient U+0000, qu'une base PostgreSQL ne peut pas comparer : {@code 400}.
     */
    private static Object lireFiltre(String recu) {
        if (recu == null || recu.isEmpty()) {
            return null;
        }
        Object filtre;
        try {
            filtre = Json.lire(recu);
        } catch (ErreurJson e) {
            throw Probleme.mauvaiseRequete("filter : expression JSON illisible");
        }
        if (contientNul(filtre)) {
            throw Probleme.mauvaiseRequete("filter : le caractère " + NUL + " n'est pas admis");
        }
        return filtre;
    }

    private static final String NUL = "U+0000";

    private static boolean contientNul(Object valeur) {
        return switch (valeur) {
            case String texte -> texte.indexOf('\u0000') >= 0;
            case Map<?, ?> objet -> objet.entrySet().stream().anyMatch(e -> contientNul(e.getKey()) || contientNul(e.getValue()));
            case List<?> liste -> liste.stream().anyMatch(Routeur::contientNul);
            case null, default -> false;
        };
    }

    /** Erreur de la base sur un texte qui contient U+0000 ({@code 22021}, « invalid byte sequence ») : filet de sécurité. */
    private static boolean texteAvecNulRefuseParLaBase(Throwable erreur) {
        for (Throwable cause = erreur; cause != null; cause = cause.getCause()) {
            if (cause instanceof java.sql.SQLException sql && "22021".equals(sql.getSQLState())) {
                return true;
            }
        }
        return false;
    }

    private static List<String> colonnes(String recu) {
        return recu == null || recu.isEmpty() ? List.of() : Arrays.stream(recu.split(",", -1)).map(Blancs::sansBlancsAutour).toList();
    }

    /** Paramètres d'une liste lus dans la requête (docs/contrat-api.md, « Paramètres d'une liste »). */
    private static ParametresDeListe parametresDeListe(Map<String, String> requete) {
        Object filtre = lireFiltre(requete.get("filter"));
        String ecran = requete.get("screen");
        return new ParametresDeListe(requete.get("page"), requete.get("size"), liste(requete.get("sort")), requete.get("q"), filtre,
                requete.containsKey("fields") ? liste(requete.get("fields")) : null, ecran == null || ecran.isEmpty() ? null : ecran, null);
    }

    private static int nombre(String recu, int parDefaut) {
        return defar.socle.moteur.Lecture.nombre(recu, parDefaut);
    }

    /** Horloge de l'essai : {@code { instant, frozen }}. */
    private Map<String, Object> horloge() {
        Map<String, Object> sortie = new LinkedHashMap<>();
        sortie.put("instant", moteur.instant());
        sortie.put("frozen", moteur.horlogeFigee());
        return sortie;
    }

    /**
     * Octets du fichier d'un lot de reprise : le champ {@code file} d'un envoi {@code multipart/form-data}, ou {@code null}
     * (corps JSON, champ absent), que la reprise refuse en {@code 400} à son rang dans l'ordre des contrôles.
     */
    private static byte[] fichierDeReprise(Object corps) {
        if (corps instanceof ControleurApi.Depot depot && depot.get("content") instanceof String contenu && depot.get("name") instanceof String) {
            return java.util.Base64.getDecoder().decode(contenu);
        }
        return null;
    }

    /** Empreinte du plan confirmé d'une application de lot : le champ {@code plan} de l'envoi, ou {@code null}. */
    private static String planConfirme(Object corps) {
        return corps instanceof ControleurApi.Depot depot && depot.get("plan") instanceof String plan ? plan : null;
    }

    private static Map<String, Object> paginer(List<Map<String, Object>> items, Map<String, String> requete) {
        return page(requete, items.size(), (nombre, debut) -> items.subList(debut.intValue(), (int) Math.min(debut + nombre, items.size())));
    }

    /** Page demandée, dont {@code lire} rend les éléments (nombre au plus, nombre d'éléments à passer). */
    private static Map<String, Object> page(Map<String, String> requete, int total, java.util.function.BiFunction<Integer, Long, List<Map<String, Object>>> lire) {
        int taille = Math.min(Math.max(nombre(requete.get("size"), 20), 1), 200);
        int page = Math.max(nombre(requete.get("page"), 1), 1);
        Map<String, Object> sortie = new LinkedHashMap<>();
        sortie.put("items", lire.apply(taille, Math.min((long) (page - 1) * taille, total)));
        sortie.put("page", page);
        sortie.put("size", taille);
        sortie.put("total", total);
        return sortie;
    }

    /** Document OpenAPI vu par la session : son /api/meta/app et les API déclarées des fonctionnalités qui lui sont ouvertes. */
    @SuppressWarnings("unchecked")
    private Map<String, Object> openApi(Session session) {
        Set<String> ouvertes = moteur.fonctionnalitesDe(session);
        List<Map<String, Object>> apis = new ArrayList<>();
        modele.fonctionnalites().forEach((ref, f) -> {
            if (ouvertes.contains(ref) && f.get("api") instanceof List<?> declarees) {
                declarees.forEach(api -> apis.add((Map<String, Object>) api));
            }
        });
        Map<String, Object> reprises = null;
        if (moteur.reprises().presentes()) {
            reprises = new LinkedHashMap<>();
            reprises.put("permises", !moteur.reprises().permises(session).isEmpty());
            reprises.put("entites", moteur.reprises().entitesVisees());
        }
        return OpenApi.document(sansTransitionsSysteme(meta.application(session)), apis, moteur.modeEssai(), reprises);
    }

    /**
     * Métadonnées sans les transitions réservées au système ({@code system: true}) : aucun utilisateur ne peut
     * les déclencher, l'OpenAPI ne les décrit pas (docs/contrat-api.md).
     */
    @SuppressWarnings("unchecked")
    private Map<String, Object> sansTransitionsSysteme(Map<String, Object> application) {
        Set<String> systeme = new java.util.HashSet<>();
        for (Map<String, Object> w : modele.workflows()) {
            if (w.get("transitions") instanceof List<?> transitions) {
                for (Object t : transitions) {
                    if (t instanceof Map<?, ?> transition && Boolean.TRUE.equals(transition.get("system"))) {
                        systeme.add(w.get("entity") + " " + transition.get("id"));
                    }
                }
            }
        }
        if (systeme.isEmpty() || !(application.get("workflows") instanceof List<?> workflows)) {
            return application;
        }
        Map<String, Object> copie = new LinkedHashMap<>(application);
        copie.put("workflows", workflows.stream().map(w -> {
            Map<String, Object> workflow = new LinkedHashMap<>((Map<String, Object>) w);
            if (workflow.get("transitions") instanceof List<?> transitions) {
                workflow.put("transitions", transitions.stream()
                        .filter(t -> !systeme.contains(workflow.get("entity") + " " + ((Map<?, ?>) t).get("id"))).toList());
            }
            return workflow;
        }).toList());
        return copie;
    }

    // ---------------------------------------------------------------- API déclarées par les fonctionnalités

    private Reponse servir(Contexte c, String visibilite) {
        String ref = c.p().get("module") + ":" + c.p().get("api");
        ApiDeclaree api = ApiDeclaree.trouver(modele, ref);
        Map<String, Object> def = api == null ? null : api.definition();
        if (def == null || !visibilite.equals(def.get("visibility"))
                || (visibilite.equals("external") && !("v" + Moteur.texte(def.get("version") == null ? 1 : def.get("version"))).equals(c.p().get("version")))) {
            throw Probleme.introuvable("API inconnue : " + ref);
        }
        if (!moteur.fonctionnalitesDe(c.session()).contains(api.fonctionnalite())) {
            throw Probleme.interdit("vous n'avez pas accès à l'API « " + (def.get("label") != null ? def.get("label") : c.p().get("api")) + " »");
        }
        String operation = api.operation();
        String attendue = switch (operation) {
            case "list", "read" -> "GET";
            case "update" -> "PATCH";
            case "delete" -> "DELETE";
            default -> "POST";
        };
        boolean surEnregistrement = List.of("read", "update", "delete", "transition").contains(operation);
        String id = c.p().get("id");
        if (!c.methode().equals(attendue) || surEnregistrement != (id != null)) {
            throw Probleme.introuvable("l'API « " + ref + " » (" + operation + ") ne s'appelle pas ainsi");
        }
        String entite = (String) def.get("entity");
        List<?> champs = api.champs();
        Session session = c.session();
        return switch (operation) {
            case "list" -> {
                ParametresDeListe recus = parametresDeListe(c.requete());
                @SuppressWarnings("unchecked")
                List<String> tri = !recus.sort().isEmpty() ? recus.sort() : def.get("sort") instanceof List<?> declare ? (List<String>) declare : List.of();
                @SuppressWarnings("unchecked")
                List<String> rendus = champs != null ? (List<String>) champs : recus.fields();
                Map<String, Object> page = new LinkedHashMap<>(moteur.lecture().lister(session, entite,
                        new ParametresDeListe(recus.page(), recus.size(), tri, recus.q(), recus.filter(), rendus, recus.screen(), (String) def.get("filter"))));
                page.put("items", ((List<?>) page.get("items")).stream().map(x -> restreindre(champs, x)).toList());
                yield Reponse.ok(page);
            }
            case "read" -> Reponse.ok(restreindre(champs, moteur.lecture().lire(session, entite, id)));
            case "create" -> Reponse.de(201, restreindre(champs, moteur.ecriture().creer(session, entite, entreeRestreinte(champs, c.corps()))));
            case "update" -> Reponse.ok(restreindre(champs, moteur.ecriture().modifier(session, entite, id, entreeRestreinte(champs, c.corps()))));
            case "delete" -> {
                moteur.ecriture().supprimer(session, entite, id);
                yield Reponse.sansCorps();
            }
            case "transition" -> Reponse.ok(restreindre(champs, moteur.transition(session, entite, id, (String) def.get("transition"), corpsDeTransition(c.corps()))));
            default -> {
                Object reponse = moteur.transactionRejouee(() -> moteur.executerApi(api.element(), corpsFacultatif(c.corps()), session));
                moteur.processus().livrer();
                yield Reponse.ok(reponse);
            }
        };
    }

    private static Object restreindre(List<?> champs, Object enr) {
        if (champs == null || !(enr instanceof Map<?, ?> objet)) {
            return enr;
        }
        Map<String, Object> restreint = new LinkedHashMap<>();
        objet.forEach((nom, valeur) -> {
            String cle = (String) nom;
            if (cle.equals("id") || cle.startsWith("_") || champs.contains(cle)) {
                restreint.put(cle, valeur);
            }
        });
        return restreint;
    }

    private static Object entreeRestreinte(List<?> champs, Object corps) {
        for (String nom : objet(corps).keySet()) {
            if (champs != null && !nom.startsWith("_") && !nom.equals("id") && !champs.contains(nom)) {
                throw Probleme.mauvaiseRequete("« " + nom + " » ne fait pas partie de cette API");
            }
        }
        return corps;
    }

    // ---------------------------------------------------------------- mode essai

    private void declarerLeModeEssai() {
        essai("GET", "personas", c -> {
            Map<String, Object> personas = new LinkedHashMap<>();
            for (Session u : moteur.utilisateurs()) {
                Map<String, Object> persona = new LinkedHashMap<>();
                persona.put("label", u.label());
                persona.put("login", u.login());
                persona.put("roles", u.appRoles());
                personas.put(u.id(), persona);
            }
            return Reponse.ok(Map.of("personas", personas));
        });
        essai("POST", "reinitialiser", c -> {
            Map<String, Object> corps = corpsFacultatif(c.corps());
            List<String> simulationsInvalides = JeuEtSimulations.problemes(corps.get("services"));
            if (!simulationsInvalides.isEmpty()) {
                throw Probleme.mauvaiseRequete(String.join(" ; ", simulationsInvalides));
            }
            if (corps.containsKey("importClosed") && !(corps.get("importClosed") instanceof Boolean)) {
                throw Probleme.mauvaiseRequete("importClosed : un booléen est attendu");
            }
            // Fenêtre de reprise (docs/conception-reprise.md, section 9) : ouverte à l'essai, sauf importClosed.
            moteur.reprises().fermerALEssai(Boolean.TRUE.equals(corps.get("importClosed")));
            Map<String, Map<String, Object>> noms = moteur.chargement().reinitialiser(corps.get("clock"), jeux(corps.get("given")),
                    simulations(corps.get("services")), corps.get("settings"));
            Map<String, Object> sortie = new LinkedHashMap<>();
            sortie.put("instant", moteur.instant());
            sortie.put("refs", noms);
            return Reponse.ok(sortie);
        });
        essai("POST", "resoudre", c -> {
            Map<String, Object> corps = objet(c.corps());
            Entite e = modele.entites().get(corps.get("entity"));
            if (e == null) {
                throw Probleme.introuvable("entité inconnue : " + corps.get("entity"));
            }
            Map<String, Object> enr = Cles.de(e, corps.get("key")) == null ? null : moteur.transaction(() -> {
                Requete requete = new Requete(modele, e);
                return moteur.magasin().premier(requete.si(moteur.magasin().vaut(requete, e.membre(e.cle()), Cles.pourRequete(e, corps.get("key")))));
            });
            if (enr == null) {
                throw Probleme.introuvable("aucun enregistrement de " + e.ref() + " n'a pour clé " + Json.ecrire(corps.get("key")));
            }
            Map<String, Object> sortie = new LinkedHashMap<>();
            sortie.put("entity", e.ref());
            sortie.put("id", enr.get(Magasin.ID));
            return Reponse.ok(sortie);
        });
        essai("POST", "horloge", c -> {
            Map<String, Object> corps = objet(c.corps());
            if (corps.containsKey("avancer")) {
                Long duree = Temps.dureeEnMs(corps.get("avancer"));
                if (duree == null) {
                    throw Probleme.mauvaiseRequete("durée illisible : " + corps.get("avancer"));
                }
                moteur.avancerHorloge(duree);
            } else {
                moteur.figerHorloge(corps.get("instant"));
                moteur.processus().echeances();
            }
            return Reponse.ok(horloge());
        });
        essai("GET", "horloge", c -> Reponse.ok(horloge()));
        essai("POST", "evenement", c -> {
            Map<String, Object> corps = objet(c.corps());
            Map<String, Object> def = modele.evenements().get(corps.get("event"));
            if (def == null) {
                throw Probleme.introuvable("événement inconnu : " + corps.get("event"));
            }
            Map<String, Object> charge = corps.get("payload") == null ? Map.of() : objet(corps.get("payload"));
            for (String nom : charge.keySet()) {
                if (!(def.get("payload") instanceof Map<?, ?> champs) || champs.get(nom) == null) {
                    throw Probleme.mauvaiseRequete("« " + nom + " » n'est pas un champ de l'événement " + corps.get("event"));
                }
            }
            String id = moteur.transactionRejouee(() -> moteur.processus().emettre((String) corps.get("event"), charge, (String) corps.get("record")));
            moteur.processus().livrer();
            return Reponse.de(202, Map.of("id", id));
        });
        essai("POST", "observer", c -> {
            Map<String, Object> corps = objet(c.corps());
            Entite e = modele.entites().get(corps.get("entity"));
            if (e == null) {
                throw Probleme.introuvable("entité inconnue : " + corps.get("entity"));
            }
            // document : { name, produced } : valeurs canoniques du document (figé : celles jointes au fichier produit), sans
            // contrôle de droits (constat document d'un scénario).
            Object document = corps.get("document");
            Map<String, Object> observe = null;
            if (document != null) {
                if (!(document instanceof Map<?, ?> d) || !(d.get("name") instanceof String nom)) {
                    throw Probleme.mauvaiseRequete("document : { name, produced }");
                }
                observe = moteur.processus().observerDocument(e.ref(), String.valueOf(corps.get("id")), nom, Boolean.TRUE.equals(d.get("produced")));
                if (observe.get("erreur") != null) {
                    throw Probleme.mauvaiseRequete((String) observe.get("erreur"));
                }
            }
            Map<String, Object> documentObserve = observe;
            return Reponse.ok(moteur.transaction(() -> {
                Map<String, Object> enr = moteur.magasin().lire(e, corps.get("id"));
                boolean existe = enr != null && !Boolean.TRUE.equals(enr.get(Magasin.SUPPRIME));
                Map<String, Object> valeurs = new LinkedHashMap<>();
                if (existe) {
                    Vue vue = moteur.vue(e, enr, Session.SYSTEME);
                    for (Object chemin : corps.get("paths") instanceof List<?> chemins ? chemins : List.of()) {
                        valeurs.put(String.valueOf(chemin), observer(auChemin(vue, String.valueOf(chemin))));
                    }
                }
                Map<String, Object> sortie = new LinkedHashMap<>();
                sortie.put("exists", existe);
                sortie.put("values", valeurs);
                sortie.put("awaiting", existe ? moteur.processus().attendus((String) corps.get("id")) : List.of());
                // history : le journal de l'enregistrement, sans contrôle de droits, même supprimé (constat history d'un scénario).
                if (Boolean.TRUE.equals(corps.get("history"))) {
                    sortie.put("history", moteur.processus().observerHistorique(e.ref(), String.valueOf(corps.get("id"))));
                }
                // changes : le journal des modifications de l'enregistrement et de ceux qu'il contient (constat changes).
                if (Boolean.TRUE.equals(corps.get("changes"))) {
                    sortie.put("changes", moteur.journal().observer(e.ref(), String.valueOf(corps.get("id"))));
                }
                if (documentObserve != null) {
                    sortie.put("document", documentObserve.get("valeurs"));
                }
                return sortie;
            }));
        });
        essai("GET", "minuteurs", c -> Reponse.ok(Map.of("items", moteur.processus().minuteurs())));
        for (String journal : List.of("evenements", "notifications", "courriels", "echecs", "appels")) {
            essai("GET", journal, c -> {
                List<Map<String, Object>> tous = moteur.processus().journal(journal);
                Map<String, Object> sortie = new LinkedHashMap<>();
                sortie.put("items", tous.subList(Math.min(Math.max(nombre(c.requete().get("depuis"), 0), 0), tous.size()), tous.size()));
                sortie.put("total", tous.size());
                return Reponse.ok(sortie);
            });
        }
        essai("GET", "non-implementes", c -> {
            List<Object> items = new ArrayList<>();
            for (PartieAImplementer partie : modele.aImplementer()) {
                if (!moteur.implemente(partie.element())) {
                    Map<String, Object> item = new LinkedHashMap<>();
                    item.put("element", partie.element());
                    item.put("usage", partie.usage().code());
                    item.put("description", partie.description());
                    item.put("called", moteur.nonImplementes().contains(partie.element()));
                    items.add(item);
                }
            }
            return Reponse.ok(Map.of("items", items));
        });
    }

    /** Simulations reçues ({@code services} : service → opération → simulation), déjà contrôlées. */
    @SuppressWarnings("unchecked")
    private static Map<String, Map<String, Object>> simulations(Object recues) {
        Map<String, Map<String, Object>> simulations = new LinkedHashMap<>();
        if (recues instanceof Map<?, ?> parService) {
            parService.forEach((service, operations) -> simulations.put((String) service, (Map<String, Object>) operations));
        }
        return simulations;
    }

    /** Jeux de données reçus ({@code [{ entity, rows }]}). */
    @SuppressWarnings("unchecked")
    private static List<JeuDeDonnees> jeux(Object recus) {
        List<JeuDeDonnees> jeux = new ArrayList<>();
        for (Object jeu : recus instanceof List<?> liste ? liste : List.of()) {
            if (!(jeu instanceof Map<?, ?> objet) || !(objet.get("entity") instanceof String entite) || !(objet.get("rows") instanceof List<?> lignes)
                    || !lignes.stream().allMatch(ligne -> ligne instanceof Map)) {
                throw Probleme.mauvaiseRequete("given : une liste de jeux de données { entity, rows } est attendue");
            }
            jeux.add(new JeuDeDonnees(entite, (List<Map<String, Object>>) lignes));
        }
        return jeux;
    }

    /** Valeur au bout d'un chemin (« salle.nom ») dans une vue ; {@code null} si une étape manque. */
    private static Object auChemin(Object donnees, String chemin) {
        Object v = donnees;
        for (String segment : chemin.split("\\.", -1)) {
            if (!(v instanceof Map<?, ?> objet) || !objet.containsKey(segment)) {
                return null;
            }
            v = objet.get(segment);
        }
        return v;
    }

    /** Ce qu'on observe d'une valeur à l'essai : un enregistrement lié y figure par son identifiant et sa clé métier. */
    private Object observer(Object v) {
        if (v instanceof List<?> liste) {
            return liste.stream().map(this::observer).toList();
        }
        if (!(v instanceof Vue vue)) {
            return v;
        }
        String cle = modele.entite(vue.entite()).cle();
        Map<String, Object> sortie = new LinkedHashMap<>();
        sortie.put("id", vue.get("id"));
        sortie.put("key", cle == null ? null : vue.get(cle));
        sortie.put("_display", vue.get("_display"));
        return sortie;
    }

    // ---------------------------------------------------------------- traitement

    /** Traite une requête ; toute erreur devient une réponse au format RFC 9457. */
    public Reponse traiter(Appel appel) {
        Session session = null;
        try {
            String methode = appel.methode().toUpperCase(Locale.ROOT);
            String[] segments = Arrays.stream(appel.chemin().replaceAll("^/+|/+$", "").split("/")).map(Routeur::decoder).toArray(String[]::new);
            if (!segments[0].equals("api")) {
                throw Probleme.introuvable("chemin inconnu : " + appel.chemin());
            }
            String[] chemin = Arrays.copyOfRange(segments, 1, segments.length);
            // Les segments littéraux passent avant les paramètres ; à défaut de route, sait-on que le chemin existe ?
            List<Route> candidates = routes.stream().filter(r -> r.sert(chemin)).sorted(Comparator.comparingLong(Route::litteraux).reversed()).toList();
            Route route = candidates.stream().filter(r -> r.methode().equals(methode) || r.methode().equals(TOUTES)).findFirst().orElse(null);
            if (route == null) {
                throw candidates.isEmpty() ? Probleme.introuvable("chemin inconnu : " + appel.chemin())
                        : new Probleme(405, "bad-request", "méthode " + appel.methode() + " non admise sur " + appel.chemin());
            }
            Map<String, String> p = new LinkedHashMap<>();
            for (int i = 0; i < route.segments().length; i++) {
                if (route.segments()[i].startsWith(":")) {
                    p.put(route.segments()[i].substring(1), chemin[i]);
                }
            }
            if (!route.anonyme()) {
                if (appel.identifiant() == null) {
                    throw new Probleme(401, "unauthenticated", "authentification requise");
                }
                session = moteur.session(appel.identifiant());
            }
            return route.traitement().apply(new Contexte(methode, p, session, appel.requete(), appel.corps()));
        } catch (Probleme probleme) {
            if (probleme.statut() == 403 && session != null) {
                // Refus d'accès (docs/conception-journal-probant.md, J8) : qui, où, pourquoi, jamais une valeur ; la référence de la
                // requête est sur la ligne. Le journal technique, pas la base : un refus répété n'y remplit rien.
                JOURNAL.atWarn().addKeyValue("utilisateur", session.login()).addKeyValue("code", probleme.code())
                        .log("Accès refusé à {} : {} {} ({})", session.login(), appel.methode(), SuiviDesRequetes.sansValeur(appel.chemin()), probleme.code());
            }
            return new Reponse(probleme.statut(), probleme.enJson(), Reponse.PROBLEME, null, null);
        } catch (RuntimeException erreur) {
            if (texteAvecNulRefuseParLaBase(erreur)) {
                // Un texte reçu qui contient U+0000 et qu'aucun contrôle n'a arrêté avant la base (docs/contrat-api.md, « Textes »).
                JOURNAL.warn("Texte avec U+0000 refusé par la base en traitant {} {}", appel.methode(), SuiviDesRequetes.sansValeur(appel.chemin()));
                Probleme probleme = Probleme.mauvaiseRequete("le caractère " + NUL + " n'est pas admis");
                return new Reponse(probleme.statut(), probleme.enJson(), Reponse.PROBLEME, null, null);
            }
            JOURNAL.error("Erreur inattendue en traitant {} {}", appel.methode(), SuiviDesRequetes.sansValeur(appel.chemin()), erreur);
            Map<String, Object> json = new Probleme(500, "internal", moteur.modeEssai() ? String.valueOf(erreur.getMessage()) : "erreur inattendue").enJson();
            if (moteur.modeEssai()) {
                json.put("trace", Arrays.stream(erreur.getStackTrace()).limit(8).map(StackTraceElement::toString).toList());
            }
            return new Reponse(500, json, Reponse.PROBLEME, null, null);
        }
    }

    private static String decoder(String segment) {
        try {
            // « + » n'est une espace que dans les paramètres d'une adresse, pas dans son chemin.
            return URLDecoder.decode(segment.replace("+", "%2B"), StandardCharsets.UTF_8);
        } catch (IllegalArgumentException e) {
            throw Probleme.mauvaiseRequete("chemin illisible");
        }
    }
}
