package defar.socle.moteur;

import static defar.socle.donnees.Nommage.citer;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import defar.socle.donnees.Identifiants;
import defar.socle.donnees.Nommage;
import defar.socle.expressions.Temps;
import defar.socle.json.Json;
import defar.socle.json.Nombres;
import defar.socle.modele.Enumeration;
import defar.socle.modele.RoleModule;

/**
 * Paramètres applicatifs (docs/conception-parametres.md, sections 7 et 8 ; docs/execution.md, « Paramètres
 * applicatifs » ; docs/contrat-api.md, « Paramètres applicatifs ») : portage de
 * {@code src/execution/parametres.js}, mêmes réponses, mêmes refus, mêmes messages.
 *
 * <p>Stockage : une ligne par paramètre dans {@code defar_parametre}, jamais effacée ({@code module},
 * {@code nom}, {@code valeur}, {@code est_defaut}, {@code version}, {@code modifie_par}, {@code modifie_le}) ;
 * revenir au défaut met {@code est_defaut} à vrai, vide la valeur et incrémente la version ; sans ligne,
 * {@code _version} vaut 0. Journal : une ligne par changement effectif dans {@code defar_parametre_journal}.
 *
 * <p>Écriture verrouillée : la ligne est insérée si elle manque ({@code INSERT … ON CONFLICT DO NOTHING}, à
 * son défaut, version 0, ce qui revient à « sans ligne »), puis relue {@code FOR UPDATE} ; de deux premiers
 * {@code PUT} simultanés, le second attend le premier, lit sa version et rend {@code 409}, jamais {@code 500}.
 * Une écriture refusée annule la transaction, ligne insérée comprise.
 *
 * <p>Lecture : les valeurs courantes sont lues <b>une fois par transaction</b> ({@code Magasin.constante}),
 * sans cache entre transactions, ce qui garde la cohérence entre instances sans invalidation : une requête,
 * une réaction livrée (chacune dans sa transaction), l'exécution d'un minuteur voient chacune la valeur de
 * leur début.
 */
public final class ParametresApplicatifs {

    private static final String TABLE = citer(Nommage.TABLE_PARAMETRES);
    private static final String JOURNAL = citer(Nommage.TABLE_JOURNAL_PARAMETRES);
    /** Clé de la lecture des valeurs dans la transaction. */
    private static final Object VALEURS = new Object();

    private final Moteur moteur;

    ParametresApplicatifs(Moteur moteur) {
        this.moteur = moteur;
    }

    /** Définitions du modèle résolu ({@code "module:nom"} → définition), vide sans paramètre. */
    public Map<String, Map<String, Object>> definitions() {
        return moteur.modele.parametres();
    }

    /** Le modèle déclare-t-il au moins un paramètre ? (routes, clé de {@code /api/meta/app}, chemins de l'OpenAPI) */
    public boolean presents() {
        return !definitions().isEmpty();
    }

    /** Ligne enregistrée d'un paramètre. */
    private record Ligne(Object valeur, boolean estDefaut, int version) {
    }

    // ---------------------------------------------------------------- lecture

    /**
     * Valeurs courantes de tous les paramètres ({@code "module:nom"} → valeur), pour le contexte d'évaluation ;
     * {@code null} sans paramètre. Lues une fois par transaction.
     */
    public Map<String, Object> valeursCourantes() {
        if (!presents()) {
            return null;
        }
        return moteur.magasin.constante(VALEURS, () -> {
            Map<String, Ligne> lignes = lignes();
            Map<String, Object> valeurs = new LinkedHashMap<>();
            definitions().forEach((id, def) -> valeurs.put(id, valeur(def, lignes.get(id))));
            return Collections.unmodifiableMap(valeurs);
        });
    }

    /**
     * Valeurs courantes lues à la première consultation seulement (une expression qui ne lit aucun paramètre
     * ne coûte aucune requête) ; {@code null} sans paramètre. C'est ce que reçoit le contexte d'évaluation.
     */
    public Map<String, Object> valeursALaDemande() {
        if (!presents()) {
            return null;
        }
        return new java.util.AbstractMap<>() {
            private Map<String, Object> lues;

            @Override
            public java.util.Set<Map.Entry<String, Object>> entrySet() {
                if (lues == null) {
                    lues = valeursCourantes();
                }
                return lues.entrySet();
            }

            @Override
            public boolean containsKey(Object cle) {
                return definitions().containsKey(cle);
            }

            @Override
            public Object get(Object cle) {
                if (lues == null) {
                    lues = valeursCourantes();
                }
                return lues.get(cle);
            }
        };
    }

    private static Object valeur(Map<String, Object> def, Ligne ligne) {
        return ligne != null && !ligne.estDefaut() ? ligne.valeur() : def.get("default");
    }

    private Map<String, Ligne> lignes() {
        Map<String, Ligne> lignes = new LinkedHashMap<>();
        moteur.magasin.jdbc().query("SELECT \"module\", \"nom\", \"valeur\"::text, \"est_defaut\", \"version\" FROM " + TABLE, rs -> {
            lignes.put(rs.getString(1) + ":" + rs.getString(2), new Ligne(lireJson(rs.getString(3)), rs.getBoolean(4), rs.getInt(5)));
        });
        return lignes;
    }

    private Ligne ligne(String id, boolean verrouiller) {
        String[] cle = cle(id);
        List<Ligne> lues = moteur.magasin.jdbc().query("SELECT \"valeur\"::text, \"est_defaut\", \"version\" FROM " + TABLE
                + " WHERE \"module\" = ? AND \"nom\" = ?" + (verrouiller ? " FOR UPDATE" : ""),
                (rs, i) -> new Ligne(lireJson(rs.getString(1)), rs.getBoolean(2), rs.getInt(3)), cle[0], cle[1]);
        return lues.isEmpty() ? null : lues.get(0);
    }

    private static Object lireJson(String texte) {
        return texte == null ? null : Json.lire(texte);
    }

    private static String[] cle(String id) {
        int deuxPoints = id.indexOf(':');
        return new String[] {id.substring(0, deuxPoints), id.substring(deuxPoints + 1)};
    }

    /** La session peut-elle modifier ce paramètre (droit {@code write} d'un de ses rôles de module) ? */
    public boolean modifiable(Session session, String id) {
        for (String role : session.roles()) {
            RoleModule r = moteur.modele.rolesDeModule().get(role);
            if (r != null && "write".equals(r.parametres().get(id))) {
                return true;
            }
        }
        return false;
    }

    /** Paramètres que la session peut modifier, dans l'ordre du modèle (clé {@code settings} de {@code /api/meta/app}). */
    public List<String> modifiables(Session session) {
        return definitions().keySet().stream().filter(id -> modifiable(session, id)).toList();
    }

    /** Un paramètre tel que le sert l'API : définition, valeur, {@code isDefault}, {@code editable}, {@code _version}. */
    private Map<String, Object> presenter(Session session, String id, Ligne ligne) {
        Map<String, Object> def = definitions().get(id);
        Map<String, Object> sortie = new LinkedHashMap<>();
        sortie.put("id", id);
        sortie.put("module", def.get("module"));
        sortie.put("name", cle(id)[1]);
        sortie.put("label", def.get("label"));
        if (def.containsKey("description")) {
            sortie.put("description", def.get("description"));
        }
        sortie.put("type", def.get("type"));
        sortie.put("default", def.get("default"));
        for (String facultatif : List.of("min", "max", "enum", "unit")) {
            if (def.containsKey(facultatif)) {
                sortie.put(facultatif, def.get(facultatif));
            }
        }
        sortie.put("value", valeur(def, ligne));
        sortie.put("isDefault", ligne == null || ligne.estDefaut());
        sortie.put("editable", modifiable(session, id));
        sortie.put("_version", ligne == null ? 0 : ligne.version());
        return sortie;
    }

    /** {@code GET /api/settings} : tous les paramètres, pour tout utilisateur connecté (les valeurs ne sont pas confidentielles). */
    public Map<String, Object> lister(Session session) {
        return moteur.transaction(() -> {
            Map<String, Ligne> lignes = lignes();
            List<Map<String, Object>> items = new ArrayList<>();
            definitions().keySet().forEach(id -> items.add(presenter(session, id, lignes.get(id))));
            Map<String, Object> sortie = new LinkedHashMap<>();
            sortie.put("items", items);
            return sortie;
        });
    }

    // ---------------------------------------------------------------- écriture

    /**
     * Contrôles communs d'une écriture, dans l'ordre du contrat : paramètre inconnu (404), corps qui n'est
     * pas un objet (400), droit {@code write} absent (403), puis la ligne est verrouillée et sa version
     * comparée à {@code _version} s'il est donné (409). Rend la ligne verrouillée (version 0 : à son défaut,
     * jamais changé).
     */
    private Ligne controler(Session session, String id, Object corps) {
        Map<String, Object> def = definitions().get(id);
        if (def == null) {
            throw Probleme.introuvable("paramètre applicatif inconnu : " + id);
        }
        if (!(corps instanceof Map<?, ?> objet)) {
            throw Probleme.mauvaiseRequete("le corps de la requête est un objet JSON");
        }
        if (!modifiable(session, id)) {
            throw Probleme.interdit("vous ne pouvez pas modifier le paramètre « " + def.get("label") + " »");
        }
        String[] cle = cle(id);
        moteur.magasin.jdbc().update("INSERT INTO " + TABLE + " (\"module\", \"nom\", \"est_defaut\", \"version\") VALUES (?, ?, true, 0) ON CONFLICT DO NOTHING",
                cle[0], cle[1]);
        Ligne ligne = ligne(id, true);
        if (objet.containsKey("_version") && !memeVersion(objet.get("_version"), ligne.version())) {
            throw new Probleme(409, "conflict", "le paramètre « " + def.get("label") + " » a été modifié entre-temps (version " + ligne.version()
                    + ", reçue " + Json.ecrire(objet.get("_version")) + ")");
        }
        return ligne;
    }

    private static boolean memeVersion(Object recue, int version) {
        return recue instanceof Number nombre && Nombres.decimal(nombre) != null && Nombres.decimal(nombre).compareTo(BigDecimal.valueOf(version)) == 0;
    }

    /** Écrit la ligne et le journal d'un changement effectif ; l'auteur est vide pour le système. */
    private void ecrire(Session session, String id, Ligne ligne, Object valeur, boolean estDefaut) {
        Map<String, Object> def = definitions().get(id);
        Object avant = valeur(def, ligne);
        Object apres = estDefaut ? def.get("default") : valeur;
        OffsetDateTime quand = moteur.maintenant().atOffset(ZoneOffset.UTC);
        String qui = session.systeme() ? null : session.login();
        String[] cle = cle(id);
        moteur.magasin.jdbc().update("UPDATE " + TABLE + " SET \"valeur\" = CAST(? AS jsonb), \"est_defaut\" = ?, \"version\" = ?, \"modifie_par\" = ?,"
                + " \"modifie_le\" = ? WHERE \"module\" = ? AND \"nom\" = ?", estDefaut ? null : Json.ecrire(valeur), estDefaut, ligne.version() + 1, qui,
                quand, cle[0], cle[1]);
        moteur.magasin.jdbc().update("INSERT INTO " + JOURNAL + " (\"id\", \"module\", \"nom\", \"modifie_le\", \"modifie_par\", \"avant\", \"apres\","
                + " \"retour_au_defaut\") VALUES (?, ?, ?, ?, ?, CAST(? AS jsonb), CAST(? AS jsonb), ?)", Identifiants.uuid(Identifiants.nouveau()),
                cle[0], cle[1], quand, qui, Json.ecrire(avant), Json.ecrire(apres), estDefaut);
        moteur.magasin.oublierConstante(VALEURS);
    }

    /** {@code PUT /api/settings/{module}/{nom}} {@code { value, _version }} : modifie la valeur (422 hors du type, des bornes ou des codes). */
    public Map<String, Object> modifier(Session session, String module, String nom, Object corps) {
        String id = module + ":" + nom;
        return moteur.transaction(() -> {
            Ligne ligne = controler(session, id, corps);
            Map<?, ?> objet = (Map<?, ?>) corps;
            Map<String, Object> probleme = controlerValeur(definitions().get(id), objet.get("value"), objet.containsKey("value"));
            if (probleme != null) {
                throw Probleme.invalide(List.of(Probleme.erreur("value", (String) probleme.get("code"), (String) probleme.get("message"))));
            }
            // Valeur et isDefault inchangés : 200 sans écriture ni journal.
            boolean inchange = !ligne.estDefaut() && Json.ecrire(ligne.valeur()).equals(Json.ecrire(objet.get("value")));
            if (!inchange) {
                ecrire(session, id, ligne, objet.get("value"), false);
            }
            return presenter(session, id, ligne(id, false));
        });
    }

    /** {@code DELETE /api/settings/{module}/{nom}} {@code { _version }} : revient au défaut. */
    public Map<String, Object> revenirAuDefaut(Session session, String module, String nom, Object corps) {
        String id = module + ":" + nom;
        return moteur.transaction(() -> {
            Ligne ligne = controler(session, id, corps);
            if (!ligne.estDefaut()) {
                ecrire(session, id, ligne, null, true);
            }
            // Un paramètre jamais changé n'a pas de ligne : celle que le verrou vient d'insérer (version 0) est retirée.
            String[] cle = cle(id);
            moteur.magasin.jdbc().update("DELETE FROM " + TABLE + " WHERE \"module\" = ? AND \"nom\" = ? AND \"version\" = 0", cle[0], cle[1]);
            return presenter(session, id, ligne(id, false));
        });
    }

    /** {@code GET /api/settings/{module}/{nom}/history} : journal du paramètre, le plus récent d'abord ; exige {@code write}. */
    public List<Map<String, Object>> historique(Session session, String module, String nom) {
        String id = module + ":" + nom;
        Map<String, Object> def = definitions().get(id);
        if (def == null) {
            throw Probleme.introuvable("paramètre applicatif inconnu : " + id);
        }
        if (!modifiable(session, id)) {
            throw Probleme.interdit("vous ne pouvez pas consulter le journal du paramètre « " + def.get("label") + " »");
        }
        return moteur.transaction(() -> moteur.magasin.jdbc().query("SELECT \"modifie_le\", \"modifie_par\", \"avant\"::text, \"apres\"::text, \"retour_au_defaut\" FROM "
                + JOURNAL + " WHERE \"module\" = ? AND \"nom\" = ? ORDER BY \"rang\" DESC", (rs, i) -> {
                    Map<String, Object> entree = new LinkedHashMap<>();
                    entree.put("at", Temps.iso(rs.getObject(1, OffsetDateTime.class).toInstant()));
                    String login = rs.getString(2);
                    Map<String, Object> auteur = new LinkedHashMap<>();
                    auteur.put("login", login);
                    auteur.put("label", login == null ? "Système" : moteur.nomDe(login));
                    entree.put("by", auteur);
                    entree.put("before", lireJson(rs.getString(3)));
                    entree.put("after", lireJson(rs.getString(4)));
                    entree.put("reset", rs.getBoolean(5));
                    return entree;
                }, module, nom));
    }

    // ---------------------------------------------------------------- essai

    /**
     * Valeurs des paramètres d'un scénario pour la réinitialisation du mode essai ({@code settings} du corps :
     * {@code { "module:nom": valeur }}), contrôlées comme une modification : paramètre inconnu, type, bornes,
     * code (400). Appelé avant de vider la base, pour qu'une requête refusée ne change rien.
     */
    public void controlerValeursDEssai(Object valeurs) {
        if (valeurs == null) {
            return;
        }
        if (!(valeurs instanceof Map<?, ?> table)) {
            throw Probleme.mauvaiseRequete("settings : valeurs attendues par paramètre ({ \"module:nom\": valeur })");
        }
        for (Map.Entry<?, ?> e : table.entrySet()) {
            Map<String, Object> def = definitions().get(String.valueOf(e.getKey()));
            if (def == null) {
                throw Probleme.mauvaiseRequete("settings : paramètre applicatif inconnu : " + e.getKey());
            }
            Map<String, Object> probleme = controlerValeur(def, e.getValue(), true);
            if (probleme != null) {
                throw Probleme.mauvaiseRequete("settings : " + e.getKey() + " : " + probleme.get("message"));
            }
        }
    }

    /**
     * Pose les valeurs (déjà contrôlées) d'un scénario dans une base qui vient d'être vidée : chaque valeur crée
     * sa ligne, en version 1, sans journal. Dans la transaction en cours.
     */
    void poserValeursDEssai(Object valeurs) {
        if (!(valeurs instanceof Map<?, ?> table)) {
            return;
        }
        OffsetDateTime quand = moteur.maintenant().atOffset(ZoneOffset.UTC);
        for (Map.Entry<?, ?> e : table.entrySet()) {
            String[] cle = cle(String.valueOf(e.getKey()));
            moteur.magasin.jdbc().update("INSERT INTO " + TABLE + " (\"module\", \"nom\", \"valeur\", \"est_defaut\", \"version\", \"modifie_par\", \"modifie_le\")"
                    + " VALUES (?, ?, CAST(? AS jsonb), false, 1, NULL, ?)", cle[0], cle[1], Json.ecrire(e.getValue()), quand);
        }
        moteur.magasin.oublierConstante(VALEURS);
    }

    // ---------------------------------------------------------------- contrôle d'une valeur

    /** Codes de l'énumération d'un paramètre de type {@code enum}. */
    private List<String> codes(Map<String, Object> def) {
        if (!"enum".equals(def.get("type"))) {
            return List.of();
        }
        Enumeration enumeration = moteur.modele.enumerations().get(def.get("enum"));
        return enumeration == null ? List.of() : enumeration.codes();
    }

    /**
     * Contrôle d'une valeur pour un paramètre (portage de {@code controlerValeur} de {@code src/parametres.js}) :
     * {@code null} si elle convient, sinon {@code { code, message }}, code {@code format} (mauvais type, date
     * illisible, code inconnu) ou {@code range} (hors des bornes). {@code donnee} : faux si la valeur est
     * absente du corps (écrite « undefined », comme {@code JSON.stringify}).
     */
    /**
     * Plus petite valeur absolue qu'un double arrondit à l'infini (Double.MAX_VALUE plus un demi-ulp, l'égalité
     * s'arrondissant au pair, donc à l'infini) : au-delà, JSON.parse ne lit pas de valeur finie.
     */
    private static final BigDecimal SEUIL_DE_L_INFINI = new BigDecimal(Double.MAX_VALUE).add(new BigDecimal(Math.ulp(Double.MAX_VALUE)).divide(BigDecimal.TWO));

    Map<String, Object> controlerValeur(Map<String, Object> def, Object valeur, boolean donnee) {
        String type = (String) def.get("type");
        String libelle = def.get("label") instanceof String l ? l : "valeur";
        String ecrite = donnee ? Json.ecrire(valeur) : "undefined";
        BigDecimal nombre = valeur instanceof Number n ? Nombres.decimal(n) : null;
        if (nombre != null && nombre.abs().compareTo(SEUIL_DE_L_INFINI) >= 0) {
            // Hors de la portée d'un double : JSON.parse le lit Infinity, que la référence refuse en format et écrit
            // « null » (JSON.stringify) ; sans quoi ce serait un refus de bornes, ou une valeur acceptée.
            nombre = null;
            ecrite = "null";
        }
        switch (type) {
            case "integer" -> {
                if (nombre == null || !Nombres.estEntier(nombre)) {
                    return probleme("format", "« " + libelle + " » attend un nombre entier, pas " + ecrite);
                }
            }
            case "decimal", "amount" -> {
                if (nombre == null) {
                    return probleme("format", "« " + libelle + " » attend un nombre, pas " + ecrite);
                }
            }
            case "boolean" -> {
                return valeur instanceof Boolean ? null : probleme("format", "« " + libelle + " » attend un booléen (true ou false), pas " + ecrite);
            }
            case "enum" -> {
                if (!(valeur instanceof String code)) {
                    return probleme("format", "« " + libelle + " » attend un code de l'énumération, pas " + ecrite);
                }
                List<String> codes = codes(def);
                return codes.contains(code) ? null
                        : probleme("format", "« " + libelle + " » : « " + code + " » n'est pas une valeur possible (" + String.join(", ", codes) + ")");
            }
            case "date" -> {
                LocalDate jour = Temps.lireDate(valeur);
                if (jour == null) {
                    return probleme("format", "« " + libelle + " » attend une date AAAA-MM-JJ, pas " + ecrite);
                }
                if (def.get("min") != null && jour.isBefore(Temps.lireDate(def.get("min")))) {
                    return probleme("range", "« " + libelle + " » doit être au plus tôt le " + def.get("min"));
                }
                if (def.get("max") != null && jour.isAfter(Temps.lireDate(def.get("max")))) {
                    return probleme("range", "« " + libelle + " » doit être au plus tard le " + def.get("max"));
                }
                return null;
            }
            default -> throw new IllegalStateException("type de paramètre inconnu : " + type);
        }
        String unite = def.get("unit") instanceof String u ? " " + u : "";
        if (def.get("min") instanceof Number min && nombre.compareTo(Nombres.decimal(min)) < 0) {
            return probleme("range", "« " + libelle + " » doit être au moins " + Nombres.ecrire(Nombres.decimal(min)) + unite);
        }
        if (def.get("max") instanceof Number max && nombre.compareTo(Nombres.decimal(max)) > 0) {
            return probleme("range", "« " + libelle + " » doit être au plus " + Nombres.ecrire(Nombres.decimal(max)) + unite);
        }
        return null;
    }

    private static Map<String, Object> probleme(String code, String message) {
        Map<String, Object> p = new LinkedHashMap<>();
        p.put("code", code);
        p.put("message", message);
        return p;
    }
}
