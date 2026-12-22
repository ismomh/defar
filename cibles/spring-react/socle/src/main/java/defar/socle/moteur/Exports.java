package defar.socle.moteur;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

import defar.socle.expressions.Temps;
import defar.socle.expressions.Valeurs;
import defar.socle.json.Blancs;
import defar.socle.json.Nombres;
import defar.socle.modele.Entite;
import defar.socle.modele.Enumeration;
import defar.socle.modele.Membre;
import defar.socle.modele.Modele;
import defar.socle.modele.NiveauAcces;
import defar.socle.modele.Regle;
import defar.socle.modele.SourceDesEtapes;
import defar.socle.modele.Tableaux;
import defar.socle.tableur.Classeur;

/**
 * Export d'un tableau d'écran (docs/conception-rapports.md, décisions R1 à R5 ; docs/execution.md, « Export d'un
 * tableau ») : le tableau que la personne voit, avec ses filtres et ses droits, en classeur xlsx, en CSV ou en valeurs
 * canoniques {@code defar-tableau/1}. Les colonnes viennent de l'écran seul : l'appelant choisit un filtre, une recherche
 * et un tri, jamais une colonne de plus. Portage de {@code src/execution/exports.js}.
 */
public final class Exports {

    public static final String FORMAT_TABLEAU = "defar-tableau/1";
    /** Formats de fichier annoncés par {@code /api/meta/app}. */
    public static final List<String> FORMATS = List.of("xlsx", "csv");
    /** Bornes d'un export (décision R3) : au-delà, un refus qui le dit, jamais un fichier coupé en silence. */
    public static final int LIGNES_MAX = 20_000;
    public static final int COLONNES_MAX = 100;

    private static final String VALEURS = "values";
    private static final String TYPE_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    private static final String TYPE_CSV = "text/csv;charset=utf-8";
    private static final List<String> MOIS = List.of("janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre",
            "décembre");
    private static final Set<String> TYPES_GARDES = Set.of("integer", "decimal", "amount", "date", "datetime", "time", "boolean");
    private static final Set<String> NOMBRES = Set.of("integer", "decimal", "amount");
    private static final Map<String, String> COMPARAISONS = Map.of("==", "=", "!=", "≠", "<", "<", "<=", "≤", ">", ">", ">=", "≥");
    private static final String AVANCE = "filtre avancé";
    private static final DateTimeFormatter MINUTE = DateTimeFormatter.ofPattern("uuuu-MM-dd'T'HH:mm");
    private static final Pattern INTERDITS_DANS_UN_NOM = Pattern.compile("[\\x00-\\x1f\\x7f\\\\/:*?\"<>|]");
    private static final Pattern SUITE_DE_BLANCS = Pattern.compile("[" + Blancs.CLASSE + "]+");
    private static final Pattern POINTS_FINAUX = Pattern.compile("\\.+$");

    private final Moteur moteur;
    private int lignesMax = LIGNES_MAX;
    private int colonnesMax = COLONNES_MAX;

    /**
     * Export rendu : les valeurs canoniques, ou un fichier.
     *
     * @param valeurs tableau {@code defar-tableau/1}, ou {@code null} pour un fichier
     */
    public record Fichier(Map<String, Object> valeurs, String type, byte[] octets, String nom, int lignes, int colonnes) {
    }

    /** Colonne calculée : sa description canonique, et comment lire et écrire ses valeurs. */
    private record Lue(Classeur.Colonne colonne, Nature nature, String premier, String suite, boolean mois) {
    }

    /**
     * Ce qui décide de l'écriture d'une valeur : le type (celui du membre ou de la colonne d'agrégat, {@code null} pour
     * une relation) et l'énumération.
     */
    record Nature(String type, String enumeration) {

        static Nature de(Membre m) {
            return new Nature(m.estRelation() ? null : m.type().code(), m.enumeration());
        }
    }

    private record Tableau(List<Lue> colonnes, List<List<Object>> lignes, long total, Integer limite) {
    }

    Exports(Moteur moteur) {
        this.moteur = moteur;
    }

    /** Bornes plus petites, pour un test. */
    public void borner(int lignes, int colonnes) {
        this.lignesMax = lignes;
        this.colonnesMax = colonnes;
    }

    /** Format demandé, contrôlé avant tout le reste : absent vaut xlsx. */
    public static String format(String recu) {
        if (recu == null || recu.isEmpty()) {
            return "xlsx";
        }
        if (!FORMATS.contains(recu) && !VALEURS.equals(recu)) {
            throw Probleme.mauvaiseRequete("format admis : xlsx, csv ou values");
        }
        return recu;
    }

    // ---------------------------------------------------------------- point d'entrée

    /**
     * Exporte un tableau d'un écran, sur une seule image des données.
     *
     * @param tableau {@code id} du tableau, ou {@code null} pour le tableau principal
     */
    public Fichier exporter(Session session, String refEcran, String format, String tableau, Object filtre, String q, List<String> tri) {
        String[] exporte = new String[2]; // l'entité et le titre de l'écran, pour le journal
        List<Map<String, Object>> cites = new ArrayList<>();
        Fichier fichier = moteur.magasin.lectureSurUneImage(() -> {
            Map<String, Object> ecran = moteur.lecture().ecran(session, refEcran);
            // L'écran tel que la personne le reçoit : un tableau réservé à d'autres rôles, ou qu'elle ne peut pas calculer, n'existe pas.
            Object contenu = Ecrans.filtrer(ecran.get("content"), new HashSet<>(session.roles()),
                    c -> moteur.agregation().calculable(session, entiteDe(c, ecran), c), c -> true);
            Map<?, ?> corps = Tableaux.aExporter(contenu, tableau);
            if (corps == null) {
                throw Probleme.introuvable("aucun tableau" + (tableau == null ? "" : " « " + tableau + " »") + " à exporter dans l'écran « " + ecran.get("title") + " »");
            }
            String ref = entiteDe(corps, ecran);
            Tableau t = Tableaux.estAgrege(corps) ? synthese(session, ref, corps, filtre, q, tri) : liste(session, ref, corps, filtre, q, tri);
            List<String> filtres = filtresEnClair(session, ref, corps, filtre, q);
            String titre = String.valueOf(ecran.get("title"));
            exporte[0] = ref;
            exporte[1] = titre;
            cites.addAll(filtresCites(entiteLue(ref, corps), filtre));
            List<Classeur.Colonne> colonnes = t.colonnes().stream().map(Lue::colonne).toList();
            if (format.equals(VALEURS)) {
                return new Fichier(enJson(refEcran, titre, corps, t, filtres), null, null, null, t.lignes().size(), colonnes.size());
            }
            String instant = dateHeureLocale(moteur.maintenant(), moteur.fuseau);
            boolean csv = format.equals("csv");
            byte[] octets = csv ? Classeur.csv(colonnes, t.lignes()) : Classeur.xlsx(colonnes, t.lignes(), coupes -> aPropos(session, titre, t, filtres, instant, coupes));
            return new Fichier(null, csv ? TYPE_CSV : TYPE_XLSX, octets, nomDuFichier(titre, instant.substring(0, 10), format), t.lignes().size(), colonnes.size());
        });
        // Un export fait sortir les données : il s'inscrit au journal de l'entité suivie, avant que rien ne soit rendu (J9).
        moteur.journal().exportation(exporte[0], session, refEcran, exporte[1], format, fichier.lignes(), cites, q != null && !q.isEmpty());
        return fichier;
    }

    /** Attributs que cite le filtre d'une personne, sans leurs valeurs. */
    private List<Map<String, Object>> filtresCites(Entite e, Object filtre) {
        java.util.Set<String> chemins = new java.util.TreeSet<>();
        citer(filtre, chemins);
        List<Map<String, Object>> cites = new ArrayList<>();
        for (String chemin : chemins) {
            Resolu resolu = resoudreChemin(moteur.modele, e, chemin);
            if (resolu != null) {
                Map<String, Object> cite = new LinkedHashMap<>();
                cite.put("name", chemin);
                cite.put("label", resolu.libelle());
                cites.add(cite);
            }
        }
        return cites;
    }

    private static void citer(Object expr, java.util.Set<String> chemins) {
        if (expr instanceof List<?> liste) {
            liste.forEach(x -> citer(x, chemins));
        } else if (expr instanceof Map<?, ?> objet) {
            objet.forEach((op, args) -> {
                Object nom = args instanceof List<?> liste && !liste.isEmpty() ? liste.get(0) : args;
                if ("var".equals(op) && nom instanceof String chemin && !chemin.isEmpty()) {
                    chemins.add(chemin);
                } else {
                    citer(args, chemins);
                }
            });
        }
    }

    private static String entiteDe(Map<?, ?> corps, Map<String, Object> ecran) {
        return corps.get("entity") instanceof String entite ? entite : (String) ecran.get("entity");
    }

    private static Map<String, Object> enJson(String refEcran, String titre, Map<?, ?> corps, Tableau t, List<String> filtres) {
        Map<String, Object> sortie = new LinkedHashMap<>();
        sortie.put("format", FORMAT_TABLEAU);
        sortie.put("screen", refEcran);
        sortie.put("title", titre);
        sortie.put("table", corps.containsKey("id") ? Moteur.texte(corps.get("id")) : null);
        sortie.put("columns", t.colonnes().stream().map(c -> {
            Map<String, Object> colonne = new LinkedHashMap<>();
            colonne.put("key", c.colonne().cle());
            colonne.put("label", c.colonne().libelle());
            colonne.put("type", c.colonne().type());
            if (c.colonne().echelle() != null) {
                colonne.put("scale", c.colonne().echelle());
            }
            if (c.colonne().devise() != null) {
                colonne.put("currency", c.colonne().devise());
            }
            if (c.colonne().groupe()) {
                colonne.put("kind", "group");
            }
            return colonne;
        }).toList());
        sortie.put("rows", t.lignes());
        sortie.put("total", t.total());
        if (t.limite() != null) {
            sortie.put("limit", t.limite());
        }
        sortie.put("filters", filtres);
        return sortie;
    }

    // ---------------------------------------------------------------- tableaux

    /** Nombre à milliers séparés par une espace insécable (48 312), écrit de même par toutes les cibles. */
    private static String milliers(long n) {
        return String.valueOf(n).replaceAll("\\B(?=(\\d{3})+$)", "\u00a0");
    }

    /** Refuse plus de lignes que la borne. */
    static void verifierLignes(long total, int max) {
        if (total > max) {
            throw new Probleme(422, "export-too-large", milliers(total) + " lignes à exporter, " + milliers(max) + " au plus : ajoutez un filtre, par exemple une période");
        }
    }

    private void verifierColonnes(int nombre) {
        if (nombre > colonnesMax) {
            throw new Probleme(422, "export-too-large", milliers(nombre) + " colonnes à exporter, " + milliers(colonnesMax) + " au plus");
        }
        if (nombre == 0) {
            throw Probleme.interdit("aucune colonne de ce tableau ne vous est lisible");
        }
    }

    /** Attribut liste d'un composant : liste, ou texte séparé par des barres. */
    private static List<String> listeBrute(Object v) {
        if (v == null) {
            return List.of();
        }
        return v instanceof List<?> l ? l.stream().map(Moteur::texte).toList()
                : Arrays.stream(Moteur.texte(v).split("\\|", -1)).map(Blancs::sansBlancsAutour).toList();
    }

    private static List<String> liste(Object v) {
        return v == null ? List.of() : v instanceof List<?> l ? l.stream().map(String::valueOf).toList() : List.of(String.valueOf(v));
    }

    private static Classeur.Colonne colonne(String cle, String libelle, String type, Object scale, Object currency, boolean groupe) {
        Integer echelle = scale == null ? null : Nombres.decimal(scale).intValue();
        return new Classeur.Colonne(cle, libelle, type != null && TYPES_GARDES.contains(type) ? type : "text",
                "amount".equals(type) ? Integer.valueOf(echelle == null ? 2 : echelle) : "decimal".equals(type) ? echelle : null,
                "amount".equals(type) && currency instanceof String devise && !devise.isEmpty() ? devise : null, groupe);
    }

    private static String titre(List<String> titres, int i, String defaut) {
        return i < titres.size() && !titres.get(i).isEmpty() ? titres.get(i) : defaut;
    }

    private Tableau liste(Session session, String ref, Map<?, ?> corps, Object filtre, String q, List<String> tri) {
        List<String> bind = liste(corps.get("bind"));
        String regle = corps.get("filter") instanceof String r && !r.isEmpty() ? r : null;
        ParametresDeListe params = new ParametresDeListe(null, null, tri.isEmpty() ? liste(corps.get("sort")) : tri, q, filtre, bind, null, regle);
        Map<String, Object> reponse = moteur.lecture().listerTout(session, ref, params, corps.get("search") == null ? null : liste(corps.get("search")),
                n -> verifierLignes(n, lignesMax));
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> items = (List<Map<String, Object>>) reponse.get("items");
        List<String> titres = listeBrute(corps.get("columns"));
        List<Lue> colonnes = new ArrayList<>();
        for (int i = 0; i < bind.size(); i++) {
            String chemin = bind.get(i);
            Resolu resolu = resoudreChemin(moteur.modele, moteur.modele.entites().get(ref), chemin);
            if (resolu == null) {
                continue;
            }
            int point = chemin.indexOf('.');
            String premier = point < 0 ? chemin : chemin.substring(0, point);
            // Une colonne que la personne ne peut pas lire est absente, sauf si une ligne la porte (approbateur désigné).
            if (moteur.niveauEntite(session, ref, premier) == NiveauAcces.NONE && items.stream().noneMatch(x -> x.containsKey(premier))) {
                continue;
            }
            if (point >= 0 && moteur.suiteIllisible(session, ref, chemin, false) != null) {
                continue;
            }
            Membre m = resolu.membre();
            Nature nature = Nature.de(m);
            colonnes.add(new Lue(colonne(chemin, titre(titres, i, resolu.libelle()), nature.type(), m.option("scale"), m.option("currency"), false), nature, premier,
                    point < 0 ? null : chemin.substring(point + 1), false));
        }
        verifierColonnes(colonnes.size());
        List<List<Object>> lignes = new ArrayList<>(items.size());
        for (Map<String, Object> x : items) {
            List<Object> ligne = new ArrayList<>(colonnes.size());
            for (Lue c : colonnes) {
                Object v = x.get(c.premier());
                ligne.add(canonique(moteur.modele.enumerations(), moteur.fuseau, c.nature(), c.suite() == null ? v : v instanceof Map<?, ?> lie ? lie.get(c.suite()) : null));
            }
            lignes.add(ligne);
        }
        return new Tableau(colonnes, lignes, (Long) reponse.get("total"), null);
    }

    /** Tableau d'une synthèse (tableau agrégé), dans la limite que l'écran lui donne. */
    private Tableau synthese(Session session, String ref, Map<?, ?> corps, Object filtre, String q, List<String> tri) {
        if (q != null && !q.isEmpty()) {
            throw Probleme.mauvaiseRequete("q : une synthèse n'a pas de recherche");
        }
        List<Object> termes = new ArrayList<>();
        if (corps.get("filter") instanceof String regle && !regle.isEmpty()) {
            termes.add(Map.of("rule", regle));
        }
        if (filtre != null) {
            termes.add(filtre);
        }
        Object limite = corps.get("limit");
        Map<String, Object> agregat = moteur.agregation().agreger(session, ref,
                new Agregation.Parametres(corps.get("source") == null ? null : String.valueOf(corps.get("source")), liste(corps.get("group")), liste(corps.get("measure")), tri.isEmpty() ? liste(corps.get("sort")) : tri,
                        limite == null ? null : Moteur.texte(limite), termes.size() > 1 ? Map.of("and", termes) : termes.isEmpty() ? null : termes.get(0)),
                lignesMax);
        int total = (Integer) agregat.get("total");
        if (limite == null) {
            verifierLignes(total, lignesMax);
        }
        List<?> decrites = (List<?>) agregat.get("columns");
        List<String> titres = listeBrute(corps.get("columns"));
        verifierColonnes(decrites.size());
        List<Lue> colonnes = new ArrayList<>();
        for (int i = 0; i < decrites.size(); i++) {
            Map<?, ?> c = (Map<?, ?>) decrites.get(i);
            String cle = (String) c.get("key");
            String libelle = (String) c.get("label");
            // Un tableur reçoit le nombre : son titre dit l'unité.
            String unite = "hours".equals(c.get("unit")) ? ", en heures" : "";
            boolean jour = "day".equals(c.get("granularity"));
            Nature nature = new Nature(jour ? "date" : "relation".equals(c.get("type")) ? null : (String) c.get("type"), (String) c.get("enum"));
            colonnes.add(new Lue(colonne(cle, (titres.size() == decrites.size() ? titre(titres, i, libelle) : libelle) + unite, nature.type(), c.get("scale"), c.get("currency"),
                    "group".equals(c.get("kind"))), nature, cle, null, "month".equals(c.get("granularity"))));
        }
        List<List<Object>> lignes = new ArrayList<>();
        for (Object rangee : (List<?>) agregat.get("rows")) {
            List<Object> ligne = new ArrayList<>(colonnes.size());
            for (Lue c : colonnes) {
                Object v = ((Map<?, ?>) rangee).get(c.premier());
                ligne.add(c.mois() && v instanceof String mois ? MOIS.get(Integer.parseInt(mois.substring(5, 7)) - 1) + " " + mois.substring(0, 4)
                        : canonique(moteur.modele.enumerations(), moteur.fuseau, c.nature(), v));
            }
            lignes.add(ligne);
        }
        return new Tableau(colonnes, lignes, total, limite != null && Boolean.TRUE.equals(agregat.get("truncated")) ? Integer.valueOf(Moteur.texte(limite)) : null);
    }

    // ---------------------------------------------------------------- valeurs canoniques

    /** Date-heure à la minute dans le fuseau de l'application : « 2027-02-03T09:05 ». */
    private static String dateHeureLocale(Instant instant, ZoneId fuseau) {
        return MINUTE.format(instant.atZone(fuseau));
    }

    private static String libelleDEnum(Map<String, Enumeration> enumerations, String ref, Object code) {
        Enumeration enumeration = ref == null ? null : enumerations.get(ref);
        return enumeration == null ? String.valueOf(code)
                : enumeration.valeurs().stream().filter(v -> v.code().equals(code)).map(Enumeration.Valeur::libelle).findFirst().orElse(String.valueOf(code));
    }

    /** Valeur canonique d'une valeur servie, selon le membre ou la colonne d'agrégat qui la décrit. */
    static Object canonique(Map<String, Enumeration> enumerations, ZoneId fuseau, Nature nature, Object v) {
        if (v == null) {
            return null;
        }
        if (v instanceof List<?> l) {
            return l.isEmpty() ? null : l.stream().map(x -> x instanceof Map<?, ?> o ? String.valueOf(o.get("_display")) : Moteur.texte(x)).collect(Collectors.joining(", "));
        }
        if (v instanceof Map<?, ?> objet) {
            return objet.get("_display") != null ? objet.get("_display") : objet.get("name");
        }
        String type = nature.type() == null ? "" : nature.type();
        if (NOMBRES.contains(type)) {
            return new BigDecimal(Nombres.ecrire(Nombres.decimal(v)));
        }
        return switch (type) {
            case "enum" -> libelleDEnum(enumerations, nature.enumeration(), v);
            case "boolean" -> Valeurs.estVrai(v);
            case "date" -> String.valueOf(v).substring(0, 10);
            case "time" -> String.valueOf(v).substring(0, 5);
            case "datetime" -> dateHeureLocale(Temps.lireInstant(v, fuseau), fuseau);
            default -> Moteur.texte(v);
        };
    }

    // ---------------------------------------------------------------- filtres en clair

    private record Resolu(Membre membre, String libelle) {
    }

    /** Membre au bout d'un chemin qui ne traverse que des relations vers un enregistrement, et son libellé. */
    private static Resolu resoudreChemin(Modele modele, Entite depart, String chemin) {
        Entite e = depart;
        Membre m = null;
        List<String> libelles = new ArrayList<>();
        String[] segments = chemin.split("\\.", -1);
        for (int i = 0; i < segments.length; i++) {
            m = e == null ? null : e.membre(segments[i]);
            if (m == null || m.cache()) {
                return null;
            }
            // « Salle » plutôt que « Salle – Nom » quand le chemin mène à l'attribut d'affichage de la relation.
            if (i == 0 || i < segments.length - 1 || !segments[i].equals(e.affichage())) {
                libelles.add(m.libelle() == null ? segments[i] : m.libelle());
            }
            e = m.estRelation() ? modele.entites().get(m.cible()) : null;
        }
        return new Resolu(m, String.join(" – ", libelles));
    }

    /**
     * Phrase d'un filtre (expression JSON Logic) pour la feuille « À propos ». Ce que la phrase ne sait pas dire est
     * annoncé comme « filtre avancé » ; un enregistrement que la personne ne voit pas n'est jamais nommé.
     */
    private String phrase(Session session, Entite e, Object expr, boolean imbriquee) {
        if (!(expr instanceof Map<?, ?> objet) || objet.isEmpty()) {
            return AVANCE;
        }
        String op = (String) objet.keySet().iterator().next();
        Object args = objet.get(op);
        if (op.equals("rule")) {
            Object nom = args instanceof List<?> l ? l.isEmpty() ? null : l.get(0) : args;
            if (!(nom instanceof String regle)) {
                return AVANCE;
            }
            String complet = regle.contains(":") ? regle : e.module() + ":" + regle;
            Regle r = moteur.modele.regles().get(complet);
            return r == null ? AVANCE : "« " + (r.libelle() != null ? r.libelle() : complet.substring(complet.indexOf(':') + 1)) + " »";
        }
        if (!(args instanceof List<?> arguments)) {
            return AVANCE;
        }
        if ((op.equals("and") || op.equals("or")) && !arguments.isEmpty()) {
            boolean plusieurs = arguments.size() > 1;
            String texte = arguments.stream().map(a -> phrase(session, e, a, plusieurs)).collect(Collectors.joining(op.equals("and") ? " et " : " ou "));
            return imbriquee && plusieurs ? "(" + texte + ")" : texte;
        }
        if (arguments.size() != 2) {
            return AVANCE;
        }
        Object gauche = arguments.get(0);
        Object droite = arguments.get(1);
        if (op.equals("in") && gauche instanceof String cherche) {
            Resolu c = cheminDe(moteur.modele, e, droite);
            return c == null ? AVANCE : c.libelle() + " contient « " + cherche + " »";
        }
        Resolu c = cheminDe(moteur.modele, e, gauche);
        if (c == null) {
            return AVANCE;
        }
        if (op.equals("in") && droite instanceof List<?> liste) {
            List<String> valeurs = liste.stream().map(v -> valeurEnClair(session, c.membre(), v)).toList();
            return valeurs.isEmpty() || valeurs.stream().anyMatch(v -> v == null) ? AVANCE : c.libelle() + " parmi " + String.join(", ", valeurs);
        }
        if (!COMPARAISONS.containsKey(op)) {
            return AVANCE;
        }
        if (droite == null || "".equals(droite)) {
            return op.equals("==") ? c.libelle() + " vide" : op.equals("!=") ? c.libelle() + " non vide" : AVANCE;
        }
        String v = valeurEnClair(session, c.membre(), droite);
        return v == null ? AVANCE : c.libelle() + " " + COMPARAISONS.get(op) + " " + v;
    }

    private static Resolu cheminDe(Modele modele, Entite e, Object x) {
        return x instanceof Map<?, ?> o && o.size() == 1 && o.get("var") instanceof String chemin ? resoudreChemin(modele, e, chemin) : null;
    }

    private String valeurEnClair(Session session, Membre m, Object v) {
        if (m.estRelation()) {
            if (!(v instanceof String id)) {
                return null;
            }
            Entite cible = moteur.modele.entite(m.cible());
            try {
                return moteur.affichage(cible, moteur.lecture().visible(session, cible, id).enr());
            } catch (Probleme invisible) {
                return "un enregistrement que vous ne voyez pas";
            }
        }
        if (v instanceof Boolean b) {
            return b ? "Oui" : "Non";
        }
        if (Valeurs.estNombre(v)) {
            return Classeur.nombreEnClair(Nombres.decimal(v));
        }
        if (!(v instanceof String texte)) {
            return null;
        }
        switch (m.type().code()) {
            case "enum" -> {
                return libelleDEnum(moteur.modele.enumerations(), m.enumeration(), texte);
            }
            case "date" -> {
                if (Temps.lireDate(texte) != null) {
                    return Classeur.dateEnClair(texte);
                }
            }
            case "datetime" -> {
                Instant instant = Temps.lireInstant(texte, moteur.fuseau);
                if (instant != null) {
                    String local = dateHeureLocale(instant, moteur.fuseau);
                    return Classeur.dateEnClair(local) + " " + local.substring(11);
                }
            }
            default -> {
                // Un texte : cité tel quel.
            }
        }
        return "« " + texte + " »";
    }

    /** Entité dont un tableau lit les attributs : la sienne, ou les décisions d'étape de la source « steps ». */
    private Entite entiteLue(String ref, Map<?, ?> corps) {
        Entite enregistree = moteur.modele.entites().get(ref);
        return SourceDesEtapes.NOM.equals(corps.get("source")) ? SourceDesEtapes.entite(enregistree) : enregistree;
    }

    /** Filtres appliqués, en clair : celui de l'écran, ceux de la personne (un par ligne), sa recherche. */
    private List<String> filtresEnClair(Session session, String ref, Map<?, ?> corps, Object filtre, String q) {
        List<String> phrases = new ArrayList<>();
        Entite e = entiteLue(ref, corps);
        if (corps.get("filter") instanceof String regle && !regle.isEmpty()) {
            phrases.add("Filtre de l'écran : " + phrase(session, e, Map.of("rule", regle), false));
        }
        if (filtre != null) {
            List<?> termes = filtre instanceof Map<?, ?> o && o.size() == 1 && o.get("and") instanceof List<?> l && !l.isEmpty() ? l : List.of(filtre);
            termes.forEach(t -> phrases.add(phrase(session, e, t, false)));
        }
        if (q != null && !q.isEmpty()) {
            phrases.add("Recherche : « " + q + " »");
        }
        return phrases;
    }

    // ---------------------------------------------------------------- fichier

    /** Titre de l'écran sans les caractères qu'un système de fichiers refuse, suivi du jour. */
    static String nomDuFichier(String titre, String jour, String extension) {
        String propre = Blancs.sansBlancsAutour(SUITE_DE_BLANCS.matcher(INTERDITS_DANS_UN_NOM.matcher(titre).replaceAll(" ")).replaceAll(" "));
        propre = Blancs.sansBlancsAutour(propre.substring(0, Math.min(100, propre.length())));
        propre = POINTS_FINAUX.matcher(propre).replaceAll("");
        return (propre.isEmpty() ? "export" : propre) + " " + jour + "." + extension;
    }

    /** Lignes de la feuille « À propos » (décision R4). */
    private List<String[]> aPropos(Session session, String titre, Tableau t, List<String> filtres, String instant, int coupes) {
        List<String[]> lignes = new ArrayList<>();
        lignes.add(new String[] {"Application", moteur.modele.app().libelle() != null ? moteur.modele.app().libelle() : moteur.modele.app().nom()});
        lignes.add(new String[] {"Écran", titre});
        lignes.add(new String[] {"Exporté le", Classeur.dateEnClair(instant) + " à " + instant.substring(11)});
        lignes.add(new String[] {"Par", moteur.nomDe(session.login())});
        List<String> phrases = filtres.isEmpty() ? List.of("Aucun") : filtres;
        for (int i = 0; i < phrases.size(); i++) {
            lignes.add(new String[] {i == 0 ? "Filtres" : "", phrases.get(i)});
        }
        lignes.add(new String[] {"Lignes", milliers(t.lignes().size())});
        if (t.limite() != null) {
            lignes.add(new String[] {"Limite", "L'écran montre les " + milliers(t.limite()) + " premières lignes sur " + milliers(t.total())});
        }
        if (coupes > 0) {
            lignes.add(new String[] {"Textes coupés", milliers(coupes) + " (un tableur n'accepte que 32\u00a0767 caractères par cellule)"});
        }
        lignes.add(new String[] {"Portée", "Ce fichier contient ce que cette personne pouvait voir à cet instant."});
        return lignes;
    }
}
