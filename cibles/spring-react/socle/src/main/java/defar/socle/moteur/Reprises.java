package defar.socle.moteur;

import static defar.socle.donnees.Nommage.citer;

import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.IdentityHashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Pattern;

import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;

import defar.socle.donnees.Identifiants;
import defar.socle.donnees.Magasin;
import defar.socle.donnees.Nommage;
import defar.socle.donnees.Requete;
import defar.socle.expressions.Temps;
import defar.socle.json.Json;
import defar.socle.modele.Entite;
import defar.socle.modele.Enumeration;
import defar.socle.modele.Membre;
import defar.socle.modele.Modele;
import defar.socle.modele.NiveauAcces;
import defar.socle.modele.RoleModule;
import defar.socle.modele.TypeAttribut;
import defar.socle.moteur.Acces.RoleSur;
import defar.socle.tableur.Classeur;
import defar.socle.tableur.Conversions;
import defar.socle.tableur.ErreurDeLot;
import defar.socle.tableur.LectureDuLot;

/**
 * Reprise de données (docs/conception-reprise.md, sections 7 à 9 ; docs/execution.md, « Reprise de données ») : portage
 * de {@code src/execution/reprise.js}. Contrôle à blanc d'un lot (un fichier CSV ou xlsx), puis application tout ou rien
 * du même fichier sur le même modèle, par un chemin propre, distinct du chargement des jeux de données (décision 15) :
 *
 * <ul>
 * <li>chaque ligne est jugée derrière un point de reprise du magasin (un {@code SAVEPOINT}) : une ligne refusée n'annule
 * pas les autres pendant le contrôle ; l'application, elle, est annulée au moindre refus ;</li>
 * <li>l'unicité se juge en base, comme à toute écriture (index des tables) ; les clés des relations se résolvent par des
 * index tenus pour le lot ;</li>
 * <li>les valeurs par défaut s'évaluent avec la session du système ; l'audit, le périmètre et les gardes de
 * l'organisation sont ceux de l'opérateur ; les membres d'état admis et les membres {@code readOnly} s'écrivent ;</li>
 * <li>aucune transition n'est franchie ; un circuit s'ouvre seulement avec {@code openCircuits}, sans bruit, son auteur
 * écarté des approbateurs ;</li>
 * <li>un seul lot d'une reprise à la fois : verrou consultatif de transaction pris sans attendre
 * ({@code pg_try_advisory_xact_lock}), sinon {@code 409 import-busy} ;</li>
 * <li>le lot et ses lignes s'écrivent dans {@code defar_reprise} et {@code defar_reprise_ligne} (tables du système,
 * version 9), hors de la transaction annulée du jugement.</li>
 * </ul>
 */
public final class Reprises {

    /** Nom de la propriété de la fin de la fenêtre ({@code DEFAR_REPRISE_DE_DONNEES_JUSQUA} dans l'environnement). */
    public static final String PROPRIETE_FENETRE = "defar.reprise-de-donnees.jusqua";

    private static final int TAILLE_PAR_DEFAUT = 200;
    private static final int TAILLE_MAXIMALE = 200;
    private static final int TAILLE_DES_LOTS_PAR_DEFAUT = 20;
    /** Date-heure ISO 8601 avec fuseau (Z ou ±hh:mm), seule forme admise pour la fin de la fenêtre. */
    private static final Pattern INSTANT_AVEC_FUSEAU = Pattern.compile("^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}(:\\d{2}(\\.\\d+)?)?(Z|[+-]\\d{2}:\\d{2})$");
    private static final List<String> ISSUES = List.of("rejected", "created", "updated", "unchanged", "warnings", "all");
    private static final List<String> TYPES_LUS = List.of("text", "email", "phone", "url", "integer", "decimal", "amount", "date", "datetime", "time",
            "boolean");
    private static final List<String> FORMATS = List.of("dateFormat", "decimal", "thousands", "true", "false", "values", "split");
    private static final String LOTS = citer(Nommage.TABLE_REPRISES);
    private static final String LIGNES = citer(Nommage.TABLE_LIGNES_DE_REPRISE);
    private static final String COLONNES_DU_LOT = "\"id\", \"reprise\", \"libelle\", \"entite\", \"statut\", \"par\", \"par_libelle\", \"controle_le\", "
            + "\"applique_le\", \"fenetre_jusqua\", \"fichier_sha256\", \"fichier_taille\", \"fichier_lignes\", \"modele_sha256\", \"comptes\", \"colonnes_ignorees\"";

    private final Moteur moteur;
    private volatile boolean fermeeALEssai;
    private volatile Instant fin;
    private Set<String> entitesVisees;

    Reprises(Moteur moteur) {
        this.moteur = moteur;
    }

    private Modele modele() {
        return moteur.modele;
    }

    private JdbcTemplate jdbc() {
        return moteur.magasin.jdbc();
    }

    // ---------------------------------------------------------------- présence, fenêtre, droits

    /** Le modèle déclare-t-il une reprise ? (les routes ne sont servies qu'alors) */
    public boolean presentes() {
        return !modele().imports().isEmpty();
    }

    /** L'entité est-elle visée par une reprise (sa lecture porte alors {@code _import}) ? */
    public boolean entiteVisee(String ref) {
        Set<String> visees = entitesVisees;
        if (visees == null) {
            visees = new LinkedHashSet<>();
            for (Map<String, Object> r : modele().imports().values()) {
                visees.add((String) r.get("entity"));
            }
            entitesVisees = visees;
        }
        return visees.contains(ref);
    }

    /** Entités visées par une reprise, dans l'ordre du modèle. */
    public List<String> entitesVisees() {
        entiteVisee("");
        return List.copyOf(entitesVisees);
    }

    /** À l'essai : fenêtre fermée ({@code importClosed} de {@code POST /api/essai/reinitialiser}) ou ouverte. */
    public void fermerALEssai(boolean fermee) {
        this.fermeeALEssai = fermee;
    }

    /**
     * Fin de la fenêtre lue de la configuration ({@link #PROPRIETE_FENETRE}) : une date-heure ISO 8601 avec fuseau. Une
     * valeur absente, sans fuseau ou illisible laisse la fenêtre fermée (son instant dépendrait de l'horloge de la
     * machine). Rend la phrase à journaliser au démarrage.
     */
    public String reglerFenetre(String brut) {
        Instant lue = finDeFenetre(brut);
        this.fin = lue;
        if (lue != null) {
            return "Reprise de données ouverte jusqu'au " + iso(lue) + " (" + PROPRIETE_FENETRE + ")";
        }
        if (brut == null || brut.isBlank()) {
            return "Reprise de données fermée (" + PROPRIETE_FENETRE + " absente)";
        }
        return "Reprise de données fermée : « " + brut.trim() + " » n'est pas une date-heure ISO 8601 avec fuseau (ex. 2027-03-31T18:00:00+00:00)";
    }

    /** Instant d'une valeur de fenêtre, ou {@code null} : date-heure ISO 8601 avec fuseau (Z ou ±hh:mm) seulement. */
    public static Instant finDeFenetre(String brut) {
        if (brut == null || !INSTANT_AVEC_FUSEAU.matcher(brut.trim()).matches()) {
            return null;
        }
        try {
            return OffsetDateTime.parse(brut.trim()).toInstant();
        } catch (java.time.format.DateTimeParseException e) {
            return null;
        }
    }

    /** Écriture ISO d'un instant de fenêtre, à la milliseconde, sans {@code .000} (comme la référence). */
    private static String iso(Instant instant) {
        return instant.truncatedTo(ChronoUnit.MILLIS).toString();
    }

    /** Fenêtre : à l'essai, ouverte sauf {@code importClosed} ; hors de l'essai, jusqu'à l'instant configuré. */
    public Map<String, Object> fenetre() {
        Map<String, Object> f = new LinkedHashMap<>();
        if (moteur.modeEssai()) {
            f.put("open", !fermeeALEssai);
            f.put("until", null);
            return f;
        }
        Instant lue = fin;
        f.put("open", lue != null && moteur.maintenant().isBefore(lue));
        f.put("until", lue == null ? null : iso(lue));
        return f;
    }

    private boolean ouverte() {
        return Boolean.TRUE.equals(fenetre().get("open"));
    }

    /** Reprises que citent les rôles de la session (après {@code for}), dans l'ordre du modèle. */
    public List<String> permises(Session session) {
        if (session == null || session.systeme()) {
            return List.of();
        }
        Set<String> citees = new LinkedHashSet<>();
        for (String role : session.roles()) {
            RoleModule def = modele().rolesDeModule().get(role);
            if (def != null) {
                citees.addAll(def.imports());
            }
        }
        return modele().imports().keySet().stream().filter(citees::contains).toList();
    }

    private record Definition(String id, Map<String, Object> r) {
        String entite() {
            return (String) r.get("entity");
        }

        String libelle() {
            return (String) r.get("label");
        }

        boolean misesAJour() {
            return "update".equals(r.get("onExisting"));
        }
    }

    private Definition definition(String module, String nom) {
        String id = module + ":" + nom;
        Map<String, Object> r = modele().imports().get(id);
        if (r == null) {
            throw Probleme.introuvable("reprise inconnue : " + id);
        }
        return new Definition(id, r);
    }

    /** Rôles de la session qui écrivent l'entité visée pour la reprise (sans for, portée all, sans filter, write, create). */
    private List<RoleSur> rolesEcrivains(Session session, Definition d) {
        List<RoleSur> trouves = new ArrayList<>();
        for (String role : session.roles()) {
            RoleModule def = modele().rolesDeModule().get(role);
            RoleModule.Droits droits = def == null ? null : def.entites().get(d.entite());
            if (droits == null || def.pour() != null || (def.portee() != null && !def.portee().tout()) || droits.filtre() != null) {
                continue;
            }
            if (droits.acces() != NiveauAcces.WRITE || !droits.creer() || (d.misesAJour() && !droits.modifier())) {
                continue;
            }
            trouves.add(new RoleSur(role, droits));
        }
        return trouves;
    }

    /** Contrôles 2 de la section 7 : rubrique, rôle écrivain, membres repris en écriture. Rend les rôles écrivains. */
    private List<RoleSur> exigerDroits(Session session, Definition d) {
        if (!permises(session).contains(d.id())) {
            throw Probleme.interdit("vous ne pouvez pas lancer la reprise « " + d.libelle() + " »");
        }
        List<RoleSur> ecrivains = rolesEcrivains(session, d);
        Entite e = modele().entite(d.entite());
        if (ecrivains.isEmpty()) {
            throw Probleme.interdit("la reprise « " + d.libelle() + " » demande un rôle sans réserve de structure, de portée all et sans filtre, qui crée"
                    + (d.misesAJour() ? " et modifie" : "") + " « " + e.pluriel() + " »");
        }
        Set<String> etats = objet(d.r().get("states")).keySet();
        List<String[]> membres = new ArrayList<>();
        objet(d.r().get("columns")).forEach((texte, c) -> membres.add(new String[] {(String) objet(c).get("member"), texte}));
        objet(d.r().get("constants")).keySet().forEach(m -> membres.add(new String[] {m, null}));
        if (d.r().get("lines") instanceof Map<?, ?> l) {
            membres.add(new String[] {(String) l.get("relation"), null});
        }
        for (String[] paire : membres) {
            Membre m = e.membre(paire[0]);
            if (m == null || etats.contains(paire[0]) || m.lectureSeule()) {
                continue;
            }
            NiveauAcces n = NiveauAcces.NONE;
            for (RoleSur role : ecrivains) {
                NiveauAcces duRole = Acces.niveauDe(role.droits(), paire[0]);
                n = duRole.compareTo(n) > 0 ? duRole : n;
            }
            if (n.compareTo(NiveauAcces.WRITE) < 0) {
                String texte = paire[1];
                throw new Probleme(403, "attribute-not-writable", "« " + m.libelle() + " »" + (texte != null ? " (colonne « " + texte + " »)" : "")
                        + " ne se saisit pas : la reprise ne l'écrit pas", List.of(erreur(texte, paire[0], "attribute-not-writable", "« " + m.libelle() + " » ne se saisit pas")));
            }
        }
        return ecrivains;
    }

    /** Octets du fichier reçu (multipart, champ file) : 400 sans lui, 413 au-delà de 10 Mio. */
    private static byte[] fichierRecu(byte[] fichier) {
        if (fichier == null) {
            throw Probleme.mauvaiseRequete("le fichier se dépose en multipart/form-data, dans le champ file");
        }
        if (fichier.length > LectureDuLot.TAILLE_MAX) {
            throw new Probleme(413, "bad-request", "le fichier pèse " + fichier.length + " octets : un lot pèse au plus 10 Mio ; découpez-le", List.of());
        }
        return fichier;
    }

    /**
     * Un seul lot d'une reprise à la fois : verrou consultatif de la transaction, pris sans attendre. Sa clé contient
     * le schéma, comme celle des autres verrous du socle : deux applications rangées dans deux schémas d'une même base
     * ne se gênent pas, même pour une reprise de même nom.
     */
    private void verrouiller(String id) {
        Boolean pris = jdbc().queryForObject("SELECT pg_try_advisory_xact_lock(hashtext(?), hashtext(current_schema() || '/' || ?))", Boolean.class,
                Nommage.TABLE_REPRISES, id);
        if (!Boolean.TRUE.equals(pris)) {
            throw new Probleme(409, "import-busy", "un autre lot de cette reprise est en cours : réessayez quand il sera terminé", List.of());
        }
    }

    // ---------------------------------------------------------------- lecture du lot

    /** Description de lecture d'une colonne (defar.socle.tableur.Conversions) pour un membre du modèle résolu. */
    private Map<String, Object> descripteur(String ref, Map<String, Object> colonne, Set<String> etats) {
        String nom = (String) colonne.get("member");
        Membre m = modele().entite(ref).membre(nom);
        Map<String, Object> d = new LinkedHashMap<>();
        d.put("member", nom);
        if (m.estRelation()) {
            Entite cible = modele().entite(m.cible());
            Membre cle = cible.cle() == null ? null : cible.membre(cible.cle());
            TypeAttribut t = cle == null ? null : cle.type();
            d.put("type", m.versUn() ? "relation" : "relations");
            d.put("key", t == TypeAttribut.INTEGER ? "integer" : t == TypeAttribut.DATE ? "date" : "text");
        } else if (m.type() == TypeAttribut.ENUM) {
            d.put("type", etats.contains(nom) ? "state" : "enum");
            List<Map<String, Object>> valeurs = new ArrayList<>();
            Enumeration en = modele().enumerations().get(m.enumeration());
            if (en != null) {
                for (Enumeration.Valeur v : en.valeurs()) {
                    Map<String, Object> x = new LinkedHashMap<>();
                    x.put("code", v.code());
                    x.put("label", v.libelle());
                    valeurs.add(x);
                }
            }
            d.put("enum", valeurs);
        } else {
            String type = m.type() == null ? "text" : m.type().name().toLowerCase(java.util.Locale.ROOT);
            d.put("type", TYPES_LUS.contains(type) ? type : "text");
        }
        for (String f : FORMATS) {
            if (colonne.containsKey(f)) {
                d.put(f, colonne.get(f));
            }
        }
        return d;
    }

    private record Lu(LectureDuLot.Lot premiere, LectureDuLot.Lot lignes) {
    }

    /** Lit le lot (et sa seconde feuille) ; lève une {@link ErreurDeLot}. */
    private Lu lire(Definition d, byte[] octets) {
        Map<String, Object> r = d.r();
        Set<String> etats = objet(r.get("states")).keySet();
        LinkedHashMap<String, Map<String, Object>> colonnes = new LinkedHashMap<>();
        objet(r.get("columns")).forEach((t, c) -> colonnes.put(t, descripteur(d.entite(), objet(c), etats)));
        Map<String, Object> source = objet(r.get("source"));
        Map<String, Object> l = r.get("lines") instanceof Map<?, ?> ? objet(r.get("lines")) : null;
        Classeur classeur = "xlsx".equals(source.get("format")) && l != null ? LectureDuLot.ouvrirClasseur(octets) : null;
        try {
            LectureDuLot.Lot premiere = LectureDuLot.lire(octets, source, colonnes, moteur.fuseau, LectureDuLot.LIGNES_MAX, classeur);
            LectureDuLot.Lot lignes = null;
            if (l != null) {
                String entite = (String) l.get("entity");
                LinkedHashMap<String, Map<String, Object>> desc = new LinkedHashMap<>();
                objet(l.get("columns")).forEach((t, c) -> desc.put(t, descripteur(entite, objet(c), Set.of())));
                // Colonne parent : lue comme la colonne de l'identité de la première feuille, rangée sous son en-tête.
                Map<String, Object> parent = new LinkedHashMap<>(colonnes.get((String) l.get("parent")));
                parent.remove("member");
                desc.put((String) l.get("parent"), parent);
                Map<String, Object> feuille = new LinkedHashMap<>();
                feuille.put("format", "xlsx");
                feuille.put("sheet", l.get("sheet"));
                feuille.put("headerRow", l.get("headerRow") instanceof Number n ? n.intValue() : 1);
                lignes = LectureDuLot.lire(octets, feuille, desc, moteur.fuseau, LectureDuLot.LIGNES_MAX, classeur);
            }
            return new Lu(premiere, lignes);
        } finally {
            if (classeur != null) {
                classeur.fermer();
            }
        }
    }

    /** Lit le lot ou rend l'erreur de lot (422, code de l'erreur). */
    private Lu lireOuRefuser(Definition d, byte[] octets) {
        try {
            return lire(d, octets);
        } catch (ErreurDeLot e) {
            throw new Probleme(422, e.code(), e.getMessage(), List.of());
        }
    }

    // ---------------------------------------------------------------- index du lot

    /** Clé d'index d'une liste de valeurs enregistrées. */
    private static String cleDIndex(List<Object> valeurs) {
        return Json.ecrire(valeurs);
    }

    /** Index des clés métier d'une table (forme canonique → identifiant), bâti une fois, complété par les écritures du lot. */
    private final class IndexDesCles {
        private final Map<String, Map<String, String>> tables = new HashMap<>();

        Map<String, String> table(String ref) {
            Map<String, String> t = tables.get(ref);
            if (t != null) {
                return t;
            }
            Map<String, String> nouvelle = new HashMap<>();
            tables.put(ref, nouvelle);
            Entite e = modele().entite(ref);
            if (e.cle() != null) {
                for (Map<String, Object> x : moteur.magasin.enregistrements(new Requete(modele(), e))) {
                    String c = Cles.de(e, x.get(e.cle()));
                    if (c != null) {
                        nouvelle.put(c, (String) x.get(Magasin.ID));
                    }
                }
            }
            return nouvelle;
        }

        String trouver(String ref, String cle) {
            return table(ref).get(cle);
        }

        void ajouter(String ref, Map<String, Object> enr) {
            Entite e = modele().entite(ref);
            if (e.cle() == null) {
                return;
            }
            String c = Cles.de(e, enr.get(e.cle()));
            if (c != null) {
                table(ref).put(c, (String) enr.get(Magasin.ID));
            }
        }
    }

    // ---------------------------------------------------------------- journal et marque

    /** Marque {@code _import} d'un enregistrement : le dernier lot appliqué qui l'a écrit (créé ou modifié), ou {@code null}. */
    public Map<String, Object> marqueDe(String ref, Object id) {
        if (Identifiants.uuid(id) == null) {
            return null;
        }
        List<Map<String, Object>> trouvees = jdbc().query("SELECT l.\"reprise\", r.\"libelle\", l.\"lot\", l.\"issue\", r.\"applique_le\", r.\"par\", r.\"par_libelle\" FROM "
                + LIGNES + " l JOIN " + LOTS + " r ON r.\"id\" = l.\"lot\" WHERE l.\"enregistrement\" = ? AND l.\"entite\" = ? AND l.\"appliquee\""
                + " AND l.\"issue\" IN ('created', 'updated') ORDER BY l.\"rang\" DESC LIMIT 1", (x, n) -> {
                    Map<String, Object> marque = new LinkedHashMap<>();
                    marque.put("import", x.getString("reprise"));
                    marque.put("label", x.getString("libelle"));
                    marque.put("run", x.getString("lot"));
                    marque.put("outcome", x.getString("issue"));
                    marque.put("at", instantLu(x, "applique_le"));
                    marque.put("by", personne(x.getString("par"), x.getString("par_libelle")));
                    return marque;
                }, Identifiants.uuid(id), ref);
        return trouvees.isEmpty() ? null : trouvees.get(0);
    }

    /** Dernière écriture d'un enregistrement par un lot appliqué : reprise, version et nombre d'entrées d'historique écrits. */
    private record DerniereEcriture(String reprise, Integer version, Integer historique) {
    }

    /** Dernières écritures des enregistrements d'une entité par un lot appliqué, en une requête. */
    private Map<String, DerniereEcriture> dernieresEcritures(String ref) {
        Map<String, DerniereEcriture> dernieres = new HashMap<>();
        jdbc().query("SELECT DISTINCT ON (\"enregistrement\") \"enregistrement\", \"reprise\", \"version\", \"historique\" FROM " + LIGNES
                + " WHERE \"entite\" = ? AND \"appliquee\" AND \"enregistrement\" IS NOT NULL AND \"issue\" IN ('created', 'updated')"
                + " ORDER BY \"enregistrement\", \"rang\" DESC", (org.springframework.jdbc.core.RowCallbackHandler) x -> dernieres.put(x.getString("enregistrement"),
                        new DerniereEcriture(x.getString("reprise"), (Integer) x.getObject("version"), (Integer) x.getObject("historique"))), ref);
        return dernieres;
    }

    /** En-tête d'un lot, tel que le garde {@code defar_reprise}. */
    private record Lot(String id, String reprise, String libelle, String entite, String statut, String par, String parLibelle, String controleLe,
            String appliqueLe, String fenetreJusqua, String sha256, long taille, int lignes, String modeleSha256, Map<String, Object> comptes,
            List<Object> colonnesIgnorees) {

        Lot avec(String statut, String par, String parLibelle, Map<String, Object> comptes, String appliqueLe) {
            return new Lot(id, reprise, libelle, entite, statut, par, parLibelle, controleLe, appliqueLe, fenetreJusqua, sha256, taille, lignes, modeleSha256,
                    comptes, colonnesIgnorees);
        }

        int refusees() {
            return comptes.get("rejected") instanceof Number n ? n.intValue() : 0;
        }
    }

    private Lot lot(ResultSet x) throws SQLException {
        return new Lot(x.getString("id"), x.getString("reprise"), x.getString("libelle"), x.getString("entite"), x.getString("statut"), x.getString("par"),
                x.getString("par_libelle"), instantLu(x, "controle_le"), instantLu(x, "applique_le"), fenetreLue(x), x.getString("fichier_sha256"),
                x.getLong("fichier_taille"), x.getInt("fichier_lignes"), x.getString("modele_sha256"), objet(Json.lire(x.getString("comptes"))),
                liste(Json.lire(x.getString("colonnes_ignorees"))));
    }

    private Lot lireLot(String id) {
        if (Identifiants.uuid(id) == null) {
            return null;
        }
        List<Lot> trouves = jdbc().query("SELECT " + COLONNES_DU_LOT + " FROM " + LOTS + " WHERE \"id\" = ?", (x, n) -> lot(x), Identifiants.uuid(id));
        return trouves.isEmpty() ? null : trouves.get(0);
    }

    /** Ligne jugée d'un lot. */
    private static final class Item {
        final int line;
        final String sheet;
        String outcome = "rejected";
        final List<Map<String, Object>> errors = new ArrayList<>();
        String record;
        Integer version;

        Item(int line, String sheet) {
            this.line = line;
            this.sheet = sheet;
        }

        boolean avecAvertissement() {
            return !"rejected".equals(outcome) && errors.stream().anyMatch(x -> Boolean.TRUE.equals(x.get("warning")));
        }
    }

    /**
     * Écrit (ou réécrit) le lot et ses lignes, dans la transaction en cours, hors du point de reprise du jugement. Une
     * ligne created ne cite son enregistrement que dans un lot appliqué ; une ligne écrite d'un lot appliqué garde aussi
     * le nombre d'entrées d'historique de l'enregistrement (garde modifie-depuis).
     */
    private void journaliser(Lot lot, List<Item> items, boolean applique) {
        JdbcTemplate jdbc = jdbc();
        jdbc.update("INSERT INTO " + LOTS + " (" + COLONNES_DU_LOT + ") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CAST(? AS jsonb), CAST(? AS jsonb))"
                + " ON CONFLICT (\"id\") DO UPDATE SET \"statut\" = EXCLUDED.\"statut\", \"par\" = EXCLUDED.\"par\", \"par_libelle\" = EXCLUDED.\"par_libelle\","
                + " \"applique_le\" = EXCLUDED.\"applique_le\", \"comptes\" = EXCLUDED.\"comptes\"",
                Identifiants.uuid(lot.id()), lot.reprise(), lot.libelle(), lot.entite(), lot.statut(), lot.par(), lot.parLibelle() == null ? "" : lot.parLibelle(),
                instant(lot.controleLe()), instant(lot.appliqueLe()), lot.fenetreJusqua() == null ? null : OffsetDateTime.parse(lot.fenetreJusqua()),
                lot.sha256(), lot.taille(), lot.lignes(), lot.modeleSha256(), Json.ecrire(lot.comptes()), Json.ecrire(lot.colonnesIgnorees()));
        jdbc.update("DELETE FROM " + LIGNES + " WHERE \"lot\" = ?", Identifiants.uuid(lot.id()));
        Map<String, Integer> entrees = applique ? moteur.processus().nombresDEntrees(lot.entite()) : Map.of();
        List<Object[]> lignes = new ArrayList<>(items.size());
        for (Item it : items) {
            boolean designe = !"created".equals(it.outcome) || applique;
            boolean ecrit = applique && ("created".equals(it.outcome) || "updated".equals(it.outcome));
            lignes.add(new Object[] {Identifiants.uuid(Identifiants.nouveau()), Identifiants.uuid(lot.id()), lot.reprise(), lot.entite(), it.line, it.sheet, it.outcome,
                designe && it.record != null ? Identifiants.uuid(it.record) : null, designe ? it.version : null,
                ecrit ? entrees.getOrDefault(it.record, 0) : null, Json.ecrire(it.errors), applique});
        }
        jdbc.batchUpdate("INSERT INTO " + LIGNES + " (\"id\", \"lot\", \"reprise\", \"entite\", \"ligne\", \"feuille\", \"issue\", \"enregistrement\", \"version\","
                + " \"historique\", \"erreurs\", \"appliquee\") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CAST(? AS jsonb), ?)", lignes);
    }

    /** En-tête d'un lot tel que le rend l'API (sans l'entité ni l'empreinte du modèle). */
    private static Map<String, Object> entete(Lot lot) {
        Map<String, Object> e = new LinkedHashMap<>();
        e.put("id", lot.id());
        e.put("import", lot.reprise());
        e.put("label", lot.libelle());
        e.put("status", lot.statut());
        e.put("by", personne(lot.par(), lot.parLibelle()));
        e.put("checkedAt", lot.controleLe());
        e.put("appliedAt", lot.appliqueLe());
        e.put("windowUntil", lot.fenetreJusqua());
        Map<String, Object> fichier = new LinkedHashMap<>();
        fichier.put("sha256", lot.sha256());
        fichier.put("size", lot.taille());
        fichier.put("lines", lot.lignes());
        e.put("file", fichier);
        e.put("counts", lot.comptes());
        e.put("ignoredColumns", lot.colonnesIgnorees());
        return e;
    }

    /** Lot tel que le rend l'API : en-tête, comptes, et une page de ses lignes ({@code outcome} : rejected par défaut). */
    private Map<String, Object> servirLot(Lot lot, Map<String, String> requete) {
        String filtre = requete.get("outcome") == null ? "rejected" : requete.get("outcome");
        String condition = switch (filtre) {
            case "all" -> "";
            case "warnings" -> " AND \"issue\" <> 'rejected' AND \"erreurs\" @> CAST('[{\"warning\": true}]' AS jsonb)";
            default -> " AND \"issue\" = ?";
        };
        List<Object> parametres = new ArrayList<>();
        parametres.add(Identifiants.uuid(lot.id()));
        if (condition.endsWith("?")) {
            parametres.add(filtre);
        }
        int size = Math.min(Math.max(Lecture.nombre(requete.get("size"), TAILLE_PAR_DEFAUT), 1), TAILLE_MAXIMALE);
        int page = Math.max(Lecture.nombre(requete.get("page"), 1), 1);
        Long total = jdbc().queryForObject("SELECT count(*) FROM " + LIGNES + " WHERE \"lot\" = ?" + condition, Long.class, parametres.toArray());
        List<Object> tranche = new ArrayList<>(parametres);
        tranche.add(size);
        tranche.add((long) (page - 1) * size);
        List<Map<String, Object>> items = jdbc().query("SELECT \"ligne\", \"feuille\", \"issue\", \"enregistrement\", \"erreurs\" FROM " + LIGNES
                + " WHERE \"lot\" = ?" + condition + " ORDER BY \"rang\" LIMIT ? OFFSET ?", (x, n) -> {
                    Map<String, Object> l = new LinkedHashMap<>();
                    l.put("line", x.getInt("ligne"));
                    if (x.getString("feuille") != null) {
                        l.put("sheet", x.getString("feuille"));
                    }
                    l.put("outcome", x.getString("issue"));
                    if (x.getString("enregistrement") != null) {
                        l.put("record", x.getString("enregistrement"));
                    }
                    l.put("errors", erreursLues(x.getString("erreurs")));
                    return l;
                }, tranche.toArray());
        Map<String, Object> sortie = entete(lot);
        sortie.put("items", items);
        sortie.put("page", page);
        sortie.put("size", size);
        sortie.put("total", total == null ? 0 : total);
        return sortie;
    }

    /** Erreurs d'une ligne relues : ordre des clés de la référence (column, path, code, message, puis warning, rule). */
    private static List<Map<String, Object>> erreursLues(String json) {
        List<Map<String, Object>> erreurs = new ArrayList<>();
        for (Object x : liste(Json.lire(json))) {
            Map<String, Object> brute = objet(x);
            Map<String, Object> e = new LinkedHashMap<>();
            for (String cle : List.of("column", "path", "code", "message")) {
                if (brute.containsKey(cle)) {
                    e.put(cle, brute.get(cle));
                }
            }
            brute.forEach(e::putIfAbsent);
            erreurs.add(e);
        }
        return erreurs;
    }

    // ---------------------------------------------------------------- jugement

    /** Erreur d'une ligne : {@code { column, path, code, message }} (column omise si aucune colonne ne porte le membre). */
    private static Map<String, Object> erreur(String column, String path, String code, String message) {
        Map<String, Object> e = new LinkedHashMap<>();
        if (column != null && !column.isEmpty()) {
            e.put("column", column);
        }
        e.put("path", path);
        e.put("code", code);
        e.put("message", message);
        return e;
    }

    private static Map<String, Object> avertissement(String column, String path, String code, String message) {
        Map<String, Object> e = erreur(column, path, code, message);
        e.put("warning", true);
        return e;
    }

    /** Refus d'une ligne : annule son point de reprise. */
    private static final class Annulation extends RuntimeException {
        private static final long serialVersionUID = 1L;

        Annulation() {
            super(null, null, false, false);
        }
    }

    /** Refus d'une application : annule le point de reprise du lot, avec ce qu'il a jugé. */
    private static final class Refus extends RuntimeException {
        private static final long serialVersionUID = 1L;
        private final transient Rendu rendu;

        Refus(Rendu rendu) {
            super(null, null, false, false);
            this.rendu = rendu;
        }
    }

    private record Rendu(List<Item> items, Map<String, Object> comptes) {
        int refusees() {
            return ((Number) comptes.get("rejected")).intValue();
        }
    }

    /** Ligne lue de la première feuille, constantes comprises. */
    private record Rangee(LectureDuLot.Ligne lue, Map<String, Object> valeurs) {
    }

    /** Ligne de la seconde feuille, avec la colonne de chacun de ses membres. */
    private record Enfant(LectureDuLot.Ligne lue) {
    }

    /** Ce que le jugement d'un lot garde d'une ligne à l'autre. */
    private final class Jugement {
        final Session session;
        final Definition d;
        final Map<String, Object> r;
        final Entite e;
        final Map<String, Object> w;
        final String champEtat;
        final List<String> chemin;
        final Map<String, String> colonneDe = new HashMap<>();
        final Map<String, Object> constantes;
        final Map<String, Object> etatsAdmis;
        final Validation.Exemptions exemptions;
        final List<String> membresRepris;
        final Map<String, Object> l;
        final Membre relationLignes;
        final Entite cibleLignes;
        final String parentLignes;
        final Map<String, String> colonneEnfant = new HashMap<>();
        final List<String> membresDesLignes = new ArrayList<>();
        final IndexDesCles cles = new IndexDesCles();
        final Map<String, String> identites = new HashMap<>();
        final List<RoleSur> ecrivains;
        final String lotId;
        Map<String, DerniereEcriture> dernieres;
        Map<String, Integer> historiques;

        Jugement(Session session, Definition d, List<RoleSur> ecrivains, String lotId) {
            this.session = session;
            this.d = d;
            this.r = d.r();
            this.e = modele().entite(d.entite());
            List<Map<String, Object>> ws = moteur.workflowsDe(e.ref());
            this.w = ws.isEmpty() ? null : ws.get(0);
            this.champEtat = w == null ? null : (String) w.get("stateField");
            this.chemin = moteur.cloisonnement().cheminDe(e.ref());
            objet(r.get("columns")).forEach((t, c) -> colonneDe.put((String) objet(c).get("member"), t));
            this.constantes = objet(r.get("constants"));
            this.etatsAdmis = objet(r.get("states"));
            Map<String, Object> exempt = objet(r.get("exempt"));
            this.exemptions = new Validation.Exemptions(Set.copyOf(textes(exempt.get("notInPast"))), Set.copyOf(textes(exempt.get("rules"))));
            Set<String> repris = new LinkedHashSet<>();
            objet(r.get("columns")).values().forEach(c -> repris.add((String) objet(c).get("member")));
            repris.addAll(constantes.keySet());
            this.membresRepris = List.copyOf(repris);
            this.l = r.get("lines") instanceof Map<?, ?> ? objet(r.get("lines")) : null;
            this.relationLignes = l == null ? null : e.membre((String) l.get("relation"));
            this.cibleLignes = relationLignes == null ? null : modele().entite(relationLignes.cible());
            this.parentLignes = l == null ? null : Conversions.normaliserTexte((String) l.get("parent"));
            if (l != null) {
                objet(l.get("columns")).forEach((t, c) -> {
                    colonneEnfant.put((String) objet(c).get("member"), t);
                    membresDesLignes.add((String) objet(c).get("member"));
                });
            }
            this.ecrivains = ecrivains;
            this.lotId = lotId;
        }

        String colonne(String nom) {
            return colonneDe.get(nom);
        }
    }

    /** Juge toutes les lignes d'un lot dans la transaction en cours ; chaque ligne derrière un point de reprise. */
    private Rendu jugerLot(Jugement j, Lu lu) {
        Entite e = j.e;
        // Index du lot, bâtis avant toute écriture, hors de tout point de reprise.
        Set<String> cibles = new LinkedHashSet<>();
        cibles.add(e.ref());
        objet(j.r.get("columns")).values().forEach(c -> {
            Membre m = e.membre((String) objet(c).get("member"));
            if (m != null && m.estRelation()) {
                cibles.add(m.cible());
            }
        });
        if (j.l != null) {
            for (String nom : j.membresDesLignes) {
                Membre m = j.cibleLignes.membre(nom);
                if (m != null && m.estRelation()) {
                    cibles.add(m.cible());
                }
            }
        }
        cibles.forEach(j.cles::table);
        List<String> match = textes(j.r.get("match"));
        for (Map<String, Object> x : moteur.magasin.enregistrements(new Requete(modele(), e))) {
            List<Object> identite = new ArrayList<>();
            match.forEach(n -> identite.add(x.get(n)));
            j.identites.put(cleDIndex(identite), (String) x.get(Magasin.ID));
        }
        j.dernieres = dernieresEcritures(e.ref());
        j.historiques = moteur.processus().nombresDEntrees(e.ref());

        // Seconde feuille : lignes par valeur d'identité du parent.
        Map<String, List<Enfant>> enfantsDe = new LinkedHashMap<>();
        if (j.l != null) {
            for (LectureDuLot.Ligne row : lu.lignes().lignes()) {
                Object parent = row.valeurs() == null ? null : row.valeurs().get(j.parentLignes);
                enfantsDe.computeIfAbsent(cleDIndex(java.util.Arrays.asList(parent)), k -> new ArrayList<>()).add(new Enfant(row));
            }
        }

        // Première passe : identités et clés du fichier (doublons, ordre des références internes, compteurs).
        List<Rangee> rows = new ArrayList<>();
        for (LectureDuLot.Ligne row : lu.premiere().lignes()) {
            Map<String, Object> valeurs = null;
            if (row.valeurs() != null) {
                valeurs = new LinkedHashMap<>(j.constantes);
                valeurs.putAll(row.valeurs());
            }
            rows.add(new Rangee(row, valeurs));
        }
        Map<String, Integer> parIdentite = new HashMap<>();
        for (Rangee row : rows) {
            List<Object> identite = identite(row, match);
            if (identite == null || identite.stream().anyMatch(Moteur::vide)) {
                continue;
            }
            parIdentite.merge(cleDIndex(identite), 1, Integer::sum);
        }
        // Compteurs des références séquentielles portés au plus grand rang repris, dans la transaction (décision 7).
        for (Membre m : e.membres().values()) {
            if (!m.estAttribut() || m.formatDeSequence() == null || !j.colonneDe.containsKey(m.nom())) {
                continue;
            }
            for (Rangee row : rows) {
                Numerotation.Lu numero = row.valeurs() == null ? null : Numerotation.relire(m.formatDeSequence(), row.valeurs().get(m.nom()));
                if (numero != null) {
                    moteur.magasin.porterCompteur(Numerotation.attribut(e.ref(), m.nom()), numero.periode(), numero.n());
                }
            }
        }
        List<Object[]> ordre = ordonner(j, rows);

        Map<Rangee, Item> parLigne = new IdentityHashMap<>();
        Map<Rangee, List<Enfant>> enfantsDeLaLigne = new IdentityHashMap<>();
        for (Object[] place : ordre) {
            Rangee row = (Rangee) place[0];
            Item item = new Item(row.lue().ligne(), null);
            parLigne.put(row, item);
            if (place[1] != null) {
                @SuppressWarnings("unchecked")
                Map<String, Object> cycle = (Map<String, Object>) place[1];
                item.errors.add(cycle);
                continue;
            }
            if (row.lue().refusee()) {
                for (Map<String, Object> x : row.lue().erreurs()) {
                    item.errors.add(erreur((String) x.get("column"), x.get("path") == null ? "" : (String) x.get("path"), (String) x.get("code"), (String) x.get("message")));
                }
                continue;
            }
            List<Enfant> enfants = List.of();
            if (j.l != null) {
                String cle = cleDIndex(java.util.Arrays.asList(row.lue().valeurs().get(match.get(0))));
                List<Enfant> trouves = enfantsDe.remove(cle);
                enfants = trouves == null ? List.of() : trouves;
                enfantsDeLaLigne.put(row, enfants);
            }
            List<String> vides = match.stream().filter(n -> Moteur.vide(row.valeurs().get(n))).toList();
            if (!vides.isEmpty()) {
                for (String n : vides) {
                    item.errors.add(erreur(j.colonne(n), n, "required", "l'identité de la ligne (« " + e.membre(n).libelle() + " ») est vide"));
                }
                continue;
            }
            List<Object> identite = identite(row, match);
            if (parIdentite.getOrDefault(cleDIndex(identite), 0) > 1) {
                item.errors.add(erreur(j.colonne(match.get(0)), match.get(0), "doublon",
                        "une autre ligne du fichier a la même identité (" + String.join(", ", identite.stream().map(Moteur::texte).toList()) + ")"));
                continue;
            }
            List<Enfant> sesEnfants = enfants;
            try {
                moteur.magasin.pointDeReprise(() -> {
                    try {
                        jugerLigne(j, row, item, sesEnfants);
                    } catch (Probleme p) {
                        item.errors.add(erreur(null, "", p.statut() == 403 ? "forbidden" : p.code(), p.getMessage()));
                    } catch (DuplicateKeyException concurrente) {
                        // Une écriture concurrente a pris une valeur unique entre le contrôle de la ligne et son écriture
                        // (SQLSTATE 23505, seulement : toute autre erreur de la base remonte et annule le lot, sans se faire passer pour
                        // une valeur unique prise ; le caractère nul, qu'elle refuserait, est refusé avant, à la conversion).
                        item.errors.add(erreur(null, "", "unique", "une valeur unique de la ligne vient d'être prise par une autre écriture"));
                    }
                    if ("rejected".equals(item.outcome)) {
                        throw new Annulation();
                    }
                    return null;
                });
            } catch (Annulation annulee) {
                item.record = null;
                item.version = null;
            }
        }
        // Lignes de la seconde feuille dont le parent est refusé, absent ou illisible : refusées (parent).
        List<Item> secondes = new ArrayList<>();
        if (j.l != null) {
            String feuille = (String) j.l.get("sheet");
            String parent = (String) j.l.get("parent");
            for (Rangee row : rows) {
                Item item = parLigne.get(row);
                if (item == null || !"rejected".equals(item.outcome)) {
                    continue;
                }
                for (Enfant enfant : enfantsDeLaLigne.getOrDefault(row, List.of())) {
                    Item s = new Item(enfant.lue().ligne(), feuille);
                    s.errors.add(erreur(parent, "", "parent", "la ligne " + row.lue().ligne() + " de la feuille principale, son parent, est refusée"));
                    secondes.add(s);
                }
            }
            for (List<Enfant> restes : enfantsDe.values()) {
                for (Enfant enfant : restes) {
                    Item s = new Item(enfant.lue().ligne(), feuille);
                    Object valeur = enfant.lue().valeurs() == null ? null : enfant.lue().valeurs().get(j.parentLignes);
                    s.errors.add(erreur(parent, "", "parent", enfant.lue().valeurs() != null
                            ? "aucune ligne lisible de la feuille principale n'a la valeur « " + (valeur == null ? "" : Moteur.texte(valeur)) + " »"
                            : "la ligne est illisible : son parent ne se trouve pas"));
                    secondes.add(s);
                }
            }
            secondes.sort((a, b) -> Integer.compare(a.line, b.line));
        }
        List<Item> tous = new ArrayList<>();
        rows.forEach(row -> tous.add(parLigne.get(row)));
        tous.addAll(secondes);
        Map<String, Object> comptes = new LinkedHashMap<>();
        for (String k : List.of("created", "updated", "unchanged", "rejected", "warnings")) {
            comptes.put(k, 0);
        }
        for (Item it : tous) {
            comptes.merge(it.outcome, 1, (a, b) -> (Integer) a + (Integer) b);
            if (it.avecAvertissement()) {
                comptes.merge("warnings", 1, (a, b) -> (Integer) a + (Integer) b);
            }
        }
        return new Rendu(tous, comptes);
    }

    private static List<Object> identite(Rangee row, List<String> match) {
        if (row.valeurs() == null) {
            return null;
        }
        List<Object> identite = new ArrayList<>();
        match.forEach(n -> identite.add(row.valeurs().get(n)));
        return identite;
    }

    /**
     * Ordre d'écriture des lignes : une ligne dont une relation vers l'entité même désigne, par sa clé métier, une autre
     * ligne du fichier passe après elle. Une boucle refuse les lignes qui la forment (cycle). Rend [ligne, erreur ou null].
     */
    private List<Object[]> ordonner(Jugement j, List<Rangee> rows) {
        Entite e = j.e;
        List<String> relations = e.membres().values().stream()
                .filter(m -> m.estRelation() && m.versUn() && e.ref().equals(m.cible()) && j.colonneDe.containsKey(m.nom())).map(Membre::nom).toList();
        List<Object[]> resultat = new ArrayList<>();
        if (relations.isEmpty() || e.cle() == null) {
            rows.forEach(row -> resultat.add(new Object[] {row, null}));
            return resultat;
        }
        Map<String, Rangee> parCle = new HashMap<>();
        for (Rangee row : rows) {
            String c = row.valeurs() == null ? null : Cles.de(e, row.valeurs().get(e.cle()));
            if (c != null) {
                parCle.put(c, row);
            }
        }
        List<Rangee> ordonnees = new ArrayList<>();
        Map<Rangee, String> etat = new IdentityHashMap<>();
        Set<Rangee> enCycle = java.util.Collections.newSetFromMap(new IdentityHashMap<>());
        for (Rangee row : rows) {
            visiter(row, new ArrayList<>(), relations, parCle, etat, enCycle, ordonnees, e);
        }
        for (Rangee row : ordonnees) {
            resultat.add(new Object[] {row, enCycle.contains(row)
                    ? erreur(j.colonne(relations.get(0)), relations.get(0), "cycle", "les lignes du fichier se désignent les unes les autres en boucle")
                    : null});
        }
        return resultat;
    }

    private static void visiter(Rangee row, List<Rangee> pile, List<String> relations, Map<String, Rangee> parCle, Map<Rangee, String> etat, Set<Rangee> enCycle,
            List<Rangee> ordonnees, Entite e) {
        if ("fait".equals(etat.get(row))) {
            return;
        }
        if ("en-cours".equals(etat.get(row))) {
            int i = 0;
            while (pile.get(i) != row) {
                i++;
            }
            enCycle.addAll(pile.subList(i, pile.size()));
            return;
        }
        etat.put(row, "en-cours");
        pile.add(row);
        for (String nom : relations) {
            Rangee dep = row.valeurs() == null ? null : parCle.get(Cles.de(e, row.valeurs().get(nom)));
            if (dep != null && dep != row) {
                visiter(dep, pile, relations, parCle, etat, enCycle, ordonnees, e);
            }
        }
        pile.remove(pile.size() - 1);
        etat.put(row, "fait");
        ordonnees.add(row);
    }

    /** Valeur résolue d'un membre repris : relations résolues en identifiants ; {@code erreur} : la clé inconnue. */
    private record Resolue(Object valeur, Object erreur) {
    }

    private Resolue resoudre(Entite e, String nom, Object valeur, IndexDesCles cles) {
        Membre m = e.membre(nom);
        if (m == null || !m.estRelation() || valeur == null) {
            return new Resolue(valeur, null);
        }
        Entite cible = modele().entite(m.cible());
        if (valeur instanceof List<?> liste) {
            List<Object> ids = new ArrayList<>();
            for (Object cle : liste) {
                String id = une(cible, cle, cles);
                if (id == null) {
                    return new Resolue(null, cle);
                }
                ids.add(id);
            }
            return new Resolue(ids, null);
        }
        String id = une(cible, valeur, cles);
        return id == null ? new Resolue(null, valeur) : new Resolue(id, null);
    }

    private static String une(Entite cible, Object cle, IndexDesCles cles) {
        String canonique = Cles.de(cible, cle);
        if (canonique == null) {
            canonique = cle instanceof String texte ? texte : null;
        }
        return canonique == null ? null : cles.trouver(cible.ref(), canonique);
    }

    /**
     * Valeur du fichier égale à la valeur enregistrée d'un membre repris. Une référence séquentielle vide dans le fichier
     * égale un numéro déjà attribué (décision 9).
     */
    private static boolean egaleALEnregistre(Membre m, Object enregistree, Object lue) {
        return Moteur.memeJson(enregistree, lue) || (m != null && m.formatDeSequence() != null && Moteur.vide(lue) && !Moteur.vide(enregistree));
    }

    /** Juge une ligne (création, inchangée, mise à jour ou refus) ; remplit l'item. */
    private void jugerLigne(Jugement j, Rangee row, Item item, List<Enfant> enfants) {
        Entite e = j.e;
        Map<String, Object> valeurs = new LinkedHashMap<>();
        for (String nom : j.membresRepris) {
            Resolue res = resoudre(e, nom, row.valeurs().get(nom), j.cles);
            if (res.erreur() != null) {
                item.errors.add(erreur(j.colonne(nom), nom, "reference", "« " + e.membre(nom).libelle() + " » : aucun enregistrement n'a la clé « " + Moteur.texte(res.erreur()) + " »"));
            } else {
                valeurs.put(nom, res.valeur());
            }
        }
        List<Map<String, Object>> lignes = null;
        if (j.relationLignes != null) {
            lignes = new ArrayList<>();
            String relation = j.relationLignes.nom();
            String feuille = (String) j.l.get("sheet");
            for (int rang = 0; rang < enfants.size(); rang++) {
                LectureDuLot.Ligne enfant = enfants.get(rang).lue();
                if (enfant.refusee()) {
                    for (Map<String, Object> x : enfant.erreurs()) {
                        String chemin = x.get("path") == null ? "" : relation + "." + rang + "." + x.get("path");
                        item.errors.add(erreur((String) x.get("column"), chemin, (String) x.get("code"), "feuille « " + feuille + " », ligne " + enfant.ligne() + " : " + x.get("message")));
                    }
                    continue;
                }
                Map<String, Object> v = new LinkedHashMap<>();
                for (Map.Entry<String, Object> champ : enfant.valeurs().entrySet()) {
                    if (champ.getKey().equals(j.parentLignes)) {
                        continue;
                    }
                    Resolue res = resoudre(j.cibleLignes, champ.getKey(), champ.getValue(), j.cles);
                    if (res.erreur() != null) {
                        item.errors.add(erreur(j.colonneEnfant.get(champ.getKey()), relation + "." + rang + "." + champ.getKey(), "reference",
                                "feuille « " + feuille + " », ligne " + enfant.ligne() + " : aucun enregistrement n'a la clé « " + Moteur.texte(res.erreur()) + " »"));
                    } else {
                        v.put(champ.getKey(), res.valeur());
                    }
                }
                lignes.add(v);
            }
        }
        if (!item.errors.isEmpty()) {
            return;
        }

        // Enregistrement existant de même identité (hors supprimés).
        List<String> match = textes(j.r.get("match"));
        List<Object> identite = new ArrayList<>();
        match.forEach(n -> identite.add(valeurs.get(n)));
        String idExistant = j.identites.get(cleDIndex(identite));
        Map<String, Object> existant = idExistant == null ? null : moteur.magasin.lire(e, idExistant);
        if (existant != null && Moteur.supprime(existant)) {
            existant = null;
        }
        if (existant != null) {
            Map<String, Object> avant = existant;
            List<String> differents = j.membresRepris.stream().filter(nom -> !egaleALEnregistre(e.membre(nom), avant.get(nom), valeurs.get(nom))).toList();
            boolean lignesDifferentes = j.relationLignes != null && !egalesCompositions(moteur.lies(e, existant, j.relationLignes), lignes, j.membresDesLignes);
            item.record = (String) existant.get(Magasin.ID);
            if (differents.isEmpty() && !lignesDifferentes) {
                item.outcome = "unchanged";
                item.version = version(existant);
                return;
            }
            String premier = match.get(0);
            if (!j.d.misesAJour()) {
                String cites = String.join(", ", differents.stream().map(n -> "« " + e.membre(n).libelle() + " »").toList());
                item.errors.add(erreur(j.colonne(premier), premier, "existe", "un enregistrement de même identité existe déjà avec d'autres valeurs ("
                        + (cites.isEmpty() ? "lignes" : cites) + ")"));
                return;
            }
            DerniereEcriture derniere = j.dernieres.get(item.record);
            if (derniere == null || !j.d.id().equals(derniere.reprise())) {
                item.errors.add(erreur(j.colonne(premier), premier, "existe",
                        "un enregistrement de même identité existe déjà, et cette reprise ne l'a pas écrit : il ne se corrige pas par un fichier"));
                return;
            }
            // Modifié, avancé ou approuvé depuis : la version a changé, ou l'historique a reçu une entrée.
            int entrees = j.historiques.getOrDefault(item.record, 0);
            if (!Objects.equals(derniere.version(), version(existant)) || (derniere.historique() == null ? 0 : derniere.historique()) != entrees) {
                item.errors.add(erreur(j.colonne(premier), premier, "modifie-depuis", "l'enregistrement a été modifié, avancé ou approuvé dans l'application depuis la reprise"));
                return;
            }
            if (j.w != null && differents.contains(j.champEtat)) {
                item.errors.add(erreur(j.colonne(j.champEtat), j.champEtat, "etat-modifie", "l'état d'un enregistrement existant ne change jamais par une reprise"));
                return;
            }
            mettreAJour(j, item, existant, valeurs, differents, lignesDifferentes ? lignes : null);
            return;
        }

        // États admis : un état vide n'en est pas un.
        for (Map.Entry<String, Object> admis : j.etatsAdmis.entrySet()) {
            String nom = admis.getKey();
            List<String> codes = textes(admis.getValue());
            Membre m = e.membre(nom);
            Object v = valeurs.get(nom);
            if (Moteur.vide(v)) {
                item.errors.add(erreur(j.colonne(nom), nom, "etat-non-admis", "l'état est vide : la reprise attend l'un des états qu'elle admet ("
                        + String.join(", ", codes.stream().map(c -> "« " + libelleDe(m, c) + " »").toList()) + ")"));
            } else if (!codes.contains(v)) {
                item.errors.add(erreur(j.colonne(nom), nom, "etat-non-admis", "l'état « " + libelleDe(m, Moteur.texte(v)) + " » n'est pas admis par cette reprise"));
            }
        }
        if (!item.errors.isEmpty()) {
            return;
        }
        creer(j, item, valeurs, lignes);
    }

    private static Integer version(Map<String, Object> enr) {
        return enr.get(Magasin.VERSION) instanceof Number n ? n.intValue() : null;
    }

    /** Deux compositions sont égales quand leurs lignes le sont, dans l'ordre, sur les seuls membres repris. */
    private static boolean egalesCompositions(List<Map<String, Object>> existants, List<Map<String, Object>> lignes, List<String> membres) {
        if (existants.size() != lignes.size()) {
            return false;
        }
        for (int i = 0; i < existants.size(); i++) {
            for (String n : membres) {
                if (!Moteur.memeJson(existants.get(i).get(n), lignes.get(i).get(n))) {
                    return false;
                }
            }
        }
        return true;
    }

    private String libelleDe(Membre m, String code) {
        Enumeration en = m == null ? null : modele().enumerations().get(m.enumeration());
        if (en != null) {
            for (Enumeration.Valeur v : en.valeurs()) {
                if (v.code().equals(code)) {
                    return v.libelle();
                }
            }
        }
        return code;
    }

    /** Valeurs complètes d'un nouvel enregistrement : défauts du système, puis valeurs reprises. */
    private Map<String, Object> nouvelEnregistrement(Entite e, Map<String, Object> valeurs) {
        Map<String, Object> enr = new LinkedHashMap<>();
        enr.put(Magasin.ID, Identifiants.nouveau());
        enr.put(Magasin.VERSION, 1);
        enr.put(Magasin.SUPPRIME, false);
        Map<String, Object> brouillon = new LinkedHashMap<>(valeurs);
        for (Membre m : e.membres().values()) {
            if (m.estCalcule() || (m.estRelation() && !modele().porteLaRelation(e, m))) {
                continue;
            }
            String nom = m.nom();
            Object valeur;
            if (valeurs.containsKey(nom)) {
                valeur = valeurs.get(nom);
            } else {
                Object d = moteur.ecriture().defaut(e, m, brouillon, Session.SYSTEME);
                valeur = d != Ecriture.ABSENT && d != null ? d : m.estRelation() && !m.versUn() ? new ArrayList<>() : null;
            }
            enr.put(nom, valeur);
            brouillon.put(nom, valeur);
        }
        return enr;
    }

    /** Erreurs de validation d'un enregistrement écrit, rapportées aux colonnes (préfixe : chemin d'une ligne de composition). */
    private static void rapporter(Item item, List<Map<String, Object>> erreurs, Map<String, String> colonneDe, String prefixe, Map<String, String> colonneEnfant) {
        for (Map<String, Object> x : erreurs) {
            String path = x.get("path") == null ? "" : (String) x.get("path");
            String membre = path.split("\\.", -1)[0];
            String column = prefixe.isEmpty() ? colonneDe.get(membre) : colonneEnfant.get(membre);
            Map<String, Object> e = erreur(column, prefixe.isEmpty() ? path : prefixe + path, (String) x.get("code"), (String) x.get("message"));
            if (x.get("rule") != null) {
                e.put("rule", x.get("rule"));
            }
            item.errors.add(e);
        }
    }

    /** Valide un enregistrement avec les exemptions de la reprise (l'entité visée seulement) ; l'unicité se juge en base. */
    private List<Map<String, Object>> validerEcrit(Jugement j, Entite e, Map<String, Object> avant, Map<String, Object> apres, Set<String> ecrites) {
        Validation.Exemptions exemptions = e == j.e ? j.exemptions : Validation.Exemptions.AUCUNE;
        return moteur.validation().valider(e, avant, apres, j.session, ecrites, j.session, exemptions);
    }

    /** Gardes de l'organisation : un refus devient l'erreur forbidden de la ligne. */
    private boolean garder(Jugement j, Item item, String operation, Map<String, Object> avant, Map<String, Object> apres) {
        try {
            moteur.garderOrganisation(j.session, j.e, operation, avant, apres, j.ecrivains);
        } catch (Probleme p) {
            item.errors.add(erreur(null, "", "forbidden", p.getMessage()));
            return false;
        }
        return true;
    }

    /** Écrit les lignes de composition d'un parent (créées) ; rend les enregistrements écrits. */
    private List<Map<String, Object>> ecrireLignes(Jugement j, Item item, Map<String, Object> parent, List<Map<String, Object>> lignes) {
        List<Map<String, Object>> ecrits = new ArrayList<>();
        Entite cible = j.cibleLignes;
        for (int rang = 0; rang < lignes.size(); rang++) {
            Map<String, Object> v = new LinkedHashMap<>(lignes.get(rang));
            v.put(j.relationLignes.inverse(), parent.get(Magasin.ID));
            Map<String, Object> enfant = nouvelEnregistrement(cible, v);
            for (String nom : moteur.numerotesALaCreation(cible.ref())) {
                if (Moteur.vide(enfant.get(nom))) {
                    enfant.put(nom, moteur.prochainNumero(cible, cible.membre(nom)));
                }
            }
            moteur.ecriture().auditer(enfant, j.session, true);
            moteur.magasin.inserer(cible, enfant);
            rapporter(item, validerEcrit(j, cible, null, enfant, Set.of()), j.colonneDe, j.relationLignes.nom() + "." + rang + ".", j.colonneEnfant);
            ecrits.add(enfant);
        }
        return ecrits;
    }

    private void creer(Jugement j, Item item, Map<String, Object> valeurs, List<Map<String, Object>> lignes) {
        Entite e = j.e;
        Map<String, Object> enr = nouvelEnregistrement(e, valeurs);
        // Référence séquentielle (décision 7) : gardée telle quelle si reprise ; absente, attribuée à la création si aucune
        // action assign ne la cite, sinon laissée vide (avertissement).
        List<String> aLaCreation = moteur.numerotesALaCreation(e.ref());
        for (Membre m : e.membres().values()) {
            if (!m.estAttribut() || m.formatDeSequence() == null || !Moteur.vide(enr.get(m.nom()))) {
                continue;
            }
            if (aLaCreation.contains(m.nom())) {
                enr.put(m.nom(), moteur.prochainNumero(e, m));
            } else {
                item.errors.add(avertissement(j.colonne(m.nom()), m.nom(), "reference-absente",
                        "« " + m.libelle() + " » reste vide : il est attribué par une transition que la reprise ne franchit pas"));
            }
        }
        if (!garder(j, item, "create", null, enr)) {
            return;
        }
        moteur.ecriture().auditer(enr, j.session, true);
        moteur.magasin.inserer(e, enr);
        if (lignes != null) {
            ecrireLignes(j, item, enr, lignes);
        }
        // Les erreurs du parent d'abord, puis celles de ses lignes, puis les avertissements.
        List<Map<String, Object>> deja = new ArrayList<>(item.errors);
        item.errors.clear();
        rapporter(item, validerEcrit(j, e, null, enr, Set.of()), j.colonneDe, "", null);
        deja.stream().filter(x -> !Boolean.TRUE.equals(x.get("warning"))).forEach(item.errors::add);
        deja.stream().filter(x -> Boolean.TRUE.equals(x.get("warning"))).forEach(item.errors::add);
        if (item.errors.stream().anyMatch(x -> !Boolean.TRUE.equals(x.get("warning")))) {
            return;
        }
        if (moteur.acces(j.session, e, enr).roles().stream().noneMatch(x -> x.droits().creer())) {
            item.errors.add(0, erreur(null, "", "forbidden", "cet enregistrement sortirait de votre périmètre"));
            return;
        }
        if (j.chemin != null && moteur.cloisonnement().structureDe(e, enr) == null) {
            item.errors.add(avertissement(j.colonne(j.chemin.get(0)), j.chemin.get(0), "hors-de-toute-portee",
                    "l'enregistrement n'est rattaché à aucune structure : seule une portée all le verra"));
        }
        // Un circuit ouvert sans auteur n'écarte personne (décision 6) : la ligne qui en ouvrirait un sans personne désignée,
        // ou sans identifiant de connexion, est refusée.
        Map<String, Object> circuits = j.r.get("openCircuits") instanceof Map<?, ?> ? objet(j.r.get("openCircuits")) : null;
        String nomAuteur = circuits == null ? null : (String) circuits.get("author");
        String auteur = j.w != null && circuits != null ? moteur.loginDe(enr.get(nomAuteur)) : null;
        if (j.w != null && circuits != null && auteur == null && ouvriraitUnCircuit(e.ref(), enr)) {
            Membre m = e.membre(nomAuteur);
            item.errors.add(0, erreur(j.colonne(nomAuteur), nomAuteur, "required", Moteur.vide(enr.get(nomAuteur))
                    ? "« " + m.libelle() + " » est vide : un circuit s'ouvre avec la personne qui l'a soumis, écartée des approbateurs"
                    : "« " + m.libelle() + " » désigne une personne sans identifiant de connexion : elle ne serait pas écartée des approbateurs du circuit ouvert"));
            return;
        }
        String id = (String) enr.get(Magasin.ID);
        // Historique : la création de source import, avec l'état écrit, avant le circuit qu'elle ouvre.
        moteur.processus().consignerReprise(e.ref(), id, j.session, j.d.id(), j.d.libelle(), j.lotId);
        if (j.w != null && circuits != null) {
            Object etat = enr.get(j.champEtat);
            moteur.processus().ouvrirCircuitsALaReprise(e.ref(), id, auteur);
            Map<String, Object> relu = moteur.magasin.lire(e, id);
            if (relu == null || !Objects.equals(relu.get(j.champEtat), etat)) {
                item.errors.add(0, erreur(j.colonne(j.champEtat), j.champEtat, "circuit-franchi",
                        "le circuit d'approbation se franchirait dès son ouverture (aucun approbateur à attendre) : la transition et ses effets seraient exécutés"));
                return;
            }
        }
        item.outcome = "created";
        item.record = id;
        item.version = version(moteur.magasin.lire(e, id));
        j.cles.ajouter(e.ref(), enr);
        List<Object> identite = new ArrayList<>();
        textes(j.r.get("match")).forEach(n -> identite.add(enr.get(n)));
        j.identites.put(cleDIndex(identite), id);
    }

    /** L'enregistrement est-il dans l'état de départ d'une transition à approbation ? */
    private boolean ouvriraitUnCircuit(String ref, Map<String, Object> enr) {
        for (Map<String, Object> w : moteur.workflowsDe(ref)) {
            Object etat = enr.get(w.get("stateField"));
            for (Object t : liste(w.get("transitions"))) {
                Map<String, Object> transition = objet(t);
                if (transition.get("approval") != null && liste(transition.get("from")).contains(etat)) {
                    return true;
                }
            }
        }
        return false;
    }

    private void mettreAJour(Jugement j, Item item, Map<String, Object> avant, Map<String, Object> valeurs, List<String> differents, List<Map<String, Object>> lignes) {
        Entite e = j.e;
        Map<String, Object> apres = new LinkedHashMap<>(avant);
        for (String nom : differents) {
            // Un numéro attribué ne se remplace jamais.
            Membre m = e.membre(nom);
            if (m.formatDeSequence() != null && !Moteur.vide(avant.get(nom))) {
                item.errors.add(erreur(j.colonne(nom), nom, "attribute-not-writable", "« " + m.libelle() + " » : un numéro attribué ne se remplace jamais"));
                return;
            }
            apres.put(nom, valeurs.get(nom));
        }
        if (!garder(j, item, "update", avant, apres)) {
            return;
        }
        apres.put(Magasin.VERSION, version(avant) + 1);
        moteur.ecriture().auditer(apres, j.session, false);
        moteur.magasin.remplacer(e, apres);
        if (lignes != null) {
            // Lignes de la composition remplacées en bloc.
            Entite cible = j.cibleLignes;
            for (Map<String, Object> x : moteur.lies(e, avant, j.relationLignes)) {
                if (cible.comportements().suppressionLogique()) {
                    Map<String, Object> supprime = new LinkedHashMap<>(x);
                    supprime.put(Magasin.SUPPRIME, true);
                    supprime.put(Magasin.VERSION, version(x) + 1);
                    moteur.ecriture().auditer(supprime, j.session, false);
                    moteur.magasin.remplacer(cible, supprime);
                } else {
                    moteur.magasin.retirer(cible, x.get(Magasin.ID));
                }
            }
            ecrireLignes(j, item, apres, lignes);
        }
        List<Map<String, Object>> deja = new ArrayList<>(item.errors);
        item.errors.clear();
        rapporter(item, validerEcrit(j, e, avant, apres, lignes != null ? Set.of(j.relationLignes.nom()) : Set.of()), j.colonneDe, "", null);
        item.errors.addAll(deja);
        if (item.errors.stream().anyMatch(x -> !Boolean.TRUE.equals(x.get("warning")))) {
            return;
        }
        if (!moteur.acces(j.session, e, apres).modification()) {
            item.errors.add(0, erreur(null, "", "forbidden", "cet enregistrement sortirait de votre périmètre"));
            return;
        }
        item.outcome = "updated";
        item.record = (String) apres.get(Magasin.ID);
        item.version = version(apres);
        j.cles.ajouter(e.ref(), apres);
    }

    // ---------------------------------------------------------------- routes

    /** {@code GET /api/imports} : reprises permises et état de la fenêtre. */
    public Map<String, Object> lister(Session session) {
        List<Map<String, Object>> items = new ArrayList<>();
        for (String id : permises(session)) {
            Map<String, Object> r = modele().imports().get(id);
            Map<String, Object> x = new LinkedHashMap<>();
            x.put("id", id);
            x.put("label", r.get("label"));
            if (r.get("description") != null) {
                x.put("description", r.get("description"));
            }
            x.put("entity", r.get("entity"));
            x.put("source", new LinkedHashMap<>(objet(r.get("source"))));
            items.add(x);
        }
        Map<String, Object> sortie = new LinkedHashMap<>();
        sortie.put("window", fenetre());
        sortie.put("items", items);
        return sortie;
    }

    /** Contrôles 1 à 3 de la section 7 : reprise, droits, fenêtre ; rend la définition et les rôles écrivains. */
    private Object[] controlesCommuns(Session session, String module, String nom) {
        Definition d = definition(module, nom);
        List<RoleSur> ecrivains = exigerDroits(session, d);
        if (!ouverte()) {
            throw new Probleme(409, "import-closed", "la reprise de données est fermée : l'exploitant ne l'a pas ouverte, ou l'instant fixé est passé", List.of());
        }
        return new Object[] {d, ecrivains};
    }

    /** {@code POST …/check} : contrôle à blanc → 201 et le lot. */
    @SuppressWarnings("unchecked")
    public Map<String, Object> controler(Session session, String module, String nom, byte[] fichier) {
        Object[] communs = controlesCommuns(session, module, nom);
        Definition d = (Definition) communs[0];
        List<RoleSur> ecrivains = (List<RoleSur>) communs[1];
        return moteur.transaction(() -> {
            verrouiller(d.id());
            byte[] octets = fichierRecu(fichier);
            Lu lu = lireOuRefuser(d, octets);
            String lotId = Identifiants.nouveau();
            Rendu rendu = moteur.magasin.essayer(() -> jugerLot(new Jugement(session, d, ecrivains, lotId), lu));
            Lot lot = new Lot(lotId, d.id(), d.libelle(), d.entite(), "checked", session.login(), moteur.nomDe(session.login()), moteur.instant(), null,
                    (String) fenetre().get("until"), sha256(octets), octets.length, lu.premiere().lignes().size(), modele().empreinte(), rendu.comptes(),
                    colonnesIgnorees(d, lu));
            journaliser(lot, rendu.items(), false);
            return servirLot(lot, Map.of());
        });
    }

    private static List<Object> colonnesIgnorees(Definition d, Lu lu) {
        List<Object> ignorees = new ArrayList<>(lu.premiere().colonnesIgnorees());
        if (lu.lignes() != null) {
            String feuille = (String) objet(d.r().get("lines")).get("sheet");
            lu.lignes().colonnesIgnorees().forEach(t -> ignorees.add(feuille + " : " + t));
        }
        return ignorees;
    }

    /** {@code POST …/runs/{id}/apply} : application tout ou rien ; 422 {@code import-rejected} avec le lot refusé. */
    @SuppressWarnings("unchecked")
    public Map<String, Object> appliquer(Session session, String module, String nom, String idLot, byte[] fichier) {
        Object[] communs = controlesCommuns(session, module, nom);
        Definition d = (Definition) communs[0];
        List<RoleSur> ecrivains = (List<RoleSur>) communs[1];
        Object[] issue = moteur.transaction(() -> {
            verrouiller(d.id());
            byte[] octets = fichierRecu(fichier);
            Lot lot = lireLot(idLot);
            if (lot == null || !lot.reprise().equals(d.id())) {
                throw Probleme.introuvable("lot inconnu : " + idLot);
            }
            if ("applied".equals(lot.statut())) {
                throw new Probleme(409, "import-applied", "ce lot est déjà appliqué", List.of());
            }
            if (!lot.sha256().equals(sha256(octets))) {
                throw new Probleme(409, "import-file-changed", "le fichier n'est pas celui du contrôle : contrôlez-le de nouveau", List.of());
            }
            if (!lot.modeleSha256().equals(modele().empreinte())) {
                throw new Probleme(409, "import-stale", "l'application a changé depuis le contrôle : contrôlez le fichier de nouveau", List.of());
            }
            if (lot.refusees() > 0) {
                throw new Probleme(409, "import-has-rejections", "le contrôle de ce lot a refusé des lignes : corrigez le fichier, puis contrôlez-le de nouveau", List.of());
            }
            Lu lu = lireOuRefuser(d, octets);
            Rendu rendu;
            try {
                rendu = moteur.magasin.pointDeReprise(() -> {
                    Rendu juge = jugerLot(new Jugement(session, d, ecrivains, lot.id()), lu);
                    if (juge.refusees() > 0) {
                        throw new Refus(juge);
                    }
                    return juge;
                });
            } catch (Refus refus) {
                Lot refuse = lot.avec("rejected", session.login(), moteur.nomDe(session.login()), refus.rendu.comptes(), null);
                journaliser(refuse, refus.rendu.items(), false);
                return new Object[] {false, servirLot(refuse, Map.of()), refus.rendu.refusees()};
            }
            Lot applique = lot.avec("applied", session.login(), moteur.nomDe(session.login()), rendu.comptes(), moteur.instant());
            journaliser(applique, rendu.items(), true);
            return new Object[] {true, servirLot(applique, Map.of()), 0};
        });
        if (!(Boolean) issue[0]) {
            throw new Probleme(422, "import-rejected", issue[2] + " ligne(s) refusée(s) à l'application : rien n'a été écrit", List.of(),
                    Map.of("run", issue[1]));
        }
        return (Map<String, Object>) issue[1];
    }

    /** {@code GET …/runs} : journal des lots de la reprise, le plus récent d'abord (lisible fenêtre fermée). */
    public Map<String, Object> lots(Session session, String module, String nom, Map<String, String> requete) {
        Definition d = definition(module, nom);
        if (!permises(session).contains(d.id())) {
            throw Probleme.interdit("vous ne pouvez pas lancer la reprise « " + d.libelle() + " »");
        }
        int size = Math.min(Math.max(Lecture.nombre(requete.get("size"), TAILLE_DES_LOTS_PAR_DEFAUT), 1), TAILLE_MAXIMALE);
        int page = Math.max(Lecture.nombre(requete.get("page"), 1), 1);
        Long total = jdbc().queryForObject("SELECT count(*) FROM " + LOTS + " WHERE \"reprise\" = ?", Long.class, d.id());
        List<Map<String, Object>> items = jdbc().query("SELECT " + COLONNES_DU_LOT + " FROM " + LOTS + " WHERE \"reprise\" = ? ORDER BY \"rang\" DESC LIMIT ? OFFSET ?",
                (x, n) -> entete(lot(x)), d.id(), size, (long) (page - 1) * size);
        Map<String, Object> sortie = new LinkedHashMap<>();
        sortie.put("items", items);
        sortie.put("page", page);
        sortie.put("size", size);
        sortie.put("total", total == null ? 0 : total);
        return sortie;
    }

    /** {@code GET …/runs/{id}} : le lot et une page de son compte rendu. */
    public Map<String, Object> lot(Session session, String module, String nom, String idLot, Map<String, String> requete) {
        Definition d = definition(module, nom);
        if (!permises(session).contains(d.id())) {
            throw Probleme.interdit("vous ne pouvez pas lancer la reprise « " + d.libelle() + " »");
        }
        Lot lot = lireLot(idLot);
        if (lot == null || !lot.reprise().equals(d.id())) {
            throw Probleme.introuvable("lot inconnu : " + idLot);
        }
        if (requete.get("outcome") != null && !ISSUES.contains(requete.get("outcome"))) {
            throw Probleme.mauvaiseRequete("outcome admis : rejected, created, updated, unchanged, warnings, all");
        }
        return servirLot(lot, requete);
    }

    // ---------------------------------------------------------------- petits outils

    private static String sha256(byte[] octets) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(octets));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private static Map<String, Object> personne(String login, String libelle) {
        Map<String, Object> p = new LinkedHashMap<>();
        p.put("login", login);
        p.put("label", libelle);
        return p;
    }

    private static OffsetDateTime instant(String iso) {
        return iso == null ? null : Temps.lireInstant(iso, ZoneOffset.UTC).atOffset(ZoneOffset.UTC);
    }

    private static String instantLu(ResultSet x, String colonne) throws SQLException {
        OffsetDateTime lu = x.getObject(colonne, OffsetDateTime.class);
        return lu == null ? null : Temps.iso(lu.toInstant());
    }

    private static String fenetreLue(ResultSet x) throws SQLException {
        OffsetDateTime lu = x.getObject("fenetre_jusqua", OffsetDateTime.class);
        return lu == null ? null : iso(lu.toInstant());
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> objet(Object valeur) {
        return valeur instanceof Map<?, ?> table ? (Map<String, Object>) table : Map.of();
    }

    @SuppressWarnings("unchecked")
    private static List<Object> liste(Object valeur) {
        return valeur instanceof List<?> l ? (List<Object>) l : List.of();
    }

    private static List<String> textes(Object valeur) {
        List<String> sortie = new ArrayList<>();
        for (Object x : liste(valeur)) {
            if (x instanceof String t) {
                sortie.add(t);
            }
        }
        return sortie;
    }
}
