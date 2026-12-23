package defar.socle.moteur;

import static defar.socle.donnees.Nommage.citer;

import java.nio.charset.StandardCharsets;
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
import defar.socle.modele.Regle;
import defar.socle.modele.RoleModule;
import defar.socle.modele.TypeAttribut;
import defar.socle.moteur.Acces.RoleSur;
import defar.socle.tableur.Cellule;
import defar.socle.tableur.Conversions;
import defar.socle.tableur.ErreurDeLot;
import defar.socle.tableur.LectureDuLot;

/**
 * Reprise de données (docs/conception-reprise.md, sections 0.2, 7 à 9 ; première version en CSV seul, section 0.8 ;
 * docs/execution.md, « Reprise de données ») : portage de {@code src/execution/reprise.js}, dont il garde les règles,
 * les codes, les messages fixes et les formes servies. Un opérateur dépose un fichier, le socle le contrôle à blanc (lot
 * {@code checked}, plan ligne par ligne), puis l'applique tout ou rien quand l'opérateur confirme ce plan (lot
 * {@code applied}) ; jamais un ETL ni une synchronisation.
 *
 * <ul>
 * <li>le lot est lié à l'opérateur ({@code import-not-yours}), au fichier (SHA-256, {@code import-file-changed}), au
 * modèle résolu et à la déclaration de la reprise ({@code import-stale}) et au plan ({@code import-plan-changed}) :
 * l'application rejuge tout dans la transaction et refuse le moindre écart ;</li>
 * <li>aucune valeur de cellule n'entre dans un message : numéro de ligne, colonne, chemin, code et message fixe ;</li>
 * <li>le fichier n'est jamais écrit : ses octets ne vivent que le temps de la requête ;</li>
 * <li>chaque ligne est jugée derrière un point de reprise du magasin (un {@code SAVEPOINT}) ; l'unicité se juge en
 * base, comme à toute écriture ; aucune transition n'est franchie, aucun effet externe ; un circuit ne s'ouvre qu'avec
 * {@code openCircuits}, sans passage automatique, l'opérateur et l'auteur déclaré écartés des approbateurs ;</li>
 * <li>une mise à jour ({@code onExisting: update}) ne touche qu'un enregistrement écrit par la même reprise et intact
 * depuis ; l'état ne change jamais ; un état non modifiable n'est corrigé qu'avec {@code correctClosed} ;</li>
 * <li>un seul lot d'une reprise à la fois : verrou consultatif de transaction pris sans attendre
 * ({@code pg_try_advisory_xact_lock}), sinon {@code 409 import-busy} (la référence n'a pas de concurrence) ;</li>
 * <li>le lot et ses lignes s'écrivent dans {@code defar_reprise} et {@code defar_reprise_ligne} (tables du système,
 * version 9), hors du point de reprise annulé du jugement ; la marque {@code _import} d'un enregistrement se lit par les
 * lignes écrites des lots appliqués.</li>
 * </ul>
 */
public final class Reprises {

    /** Nom de la propriété de la fin de la fenêtre ({@code DEFAR_REPRISE_DE_DONNEES_JUSQUA} dans l'environnement). */
    public static final String PROPRIETE_FENETRE = "defar.reprise-de-donnees.jusqua";
    /** Nom de la propriété du motif de l'ouverture ({@code DEFAR_REPRISE_DE_DONNEES_MOTIF} dans l'environnement). */
    public static final String PROPRIETE_MOTIF = "defar.reprise-de-donnees.motif";

    private static final int TAILLE_PAR_DEFAUT = 200;
    private static final int TAILLE_MAXIMALE = 1000;
    private static final int TAILLE_DES_LOTS_PAR_DEFAUT = 20;
    private static final int TAILLE_DES_LOTS_MAXIMALE = 200;
    /** Date-heure ISO 8601 avec fuseau (Z ou ±hh:mm), seule forme admise pour la fin de la fenêtre. */
    private static final Pattern INSTANT_AVEC_FUSEAU = Pattern.compile("^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}(:\\d{2}(\\.\\d+)?)?(Z|[+-]\\d{2}:\\d{2})$");
    private static final List<String> ISSUES = List.of("created", "updated", "unchanged", "rejected");
    private static final List<String> FORMATS = List.of("dateFormat", "decimal", "thousands", "true", "false", "values", "split");
    private static final String LOTS = citer(Nommage.TABLE_REPRISES);
    private static final String LIGNES = citer(Nommage.TABLE_LIGNES_DE_REPRISE);
    private static final String COLONNES_DU_LOT = "\"id\", \"reprise\", \"libelle\", \"entite\", \"statut\", \"par\", \"par_libelle\", \"controle_le\", "
            + "\"applique_le\", \"rejete_le\", \"fenetre_jusqua\", \"fichier_sha256\", \"fichier_taille\", \"fichier_lignes\", \"modele_sha256\", "
            + "\"declaration_sha256\", \"plan_sha256\", \"plan\", \"comptes\", \"colonnes_ignorees\", \"exemptions\"";

    /**
     * Messages fixes des erreurs de ligne, par code, précédés du libellé du membre (décisions 11 et 17) : ceux de la
     * validation commune citent parfois la valeur reçue ; sur le chemin de la reprise, ils sont remplacés.
     */
    private static final Map<String, String> MESSAGES = Map.ofEntries(Map.entry("required", "est obligatoire"),
            Map.entry("reference", "désigne un enregistrement introuvable"), Map.entry("unique", "reprend une valeur déjà utilisée"),
            Map.entry("format", "n'a pas une forme admise"), Map.entry("maxLength", "dépasse la longueur admise"),
            Map.entry("maxItems", "dépasse le nombre de lignes admis"),
            Map.entry("pattern", "n'a pas la forme attendue"), Map.entry("min", "est sous le minimum admis"), Map.entry("max", "dépasse le maximum admis"),
            Map.entry("notInPast", "ne peut pas être dans le passé"), Map.entry("cycle", "formerait une boucle de structures"),
            Map.entry("doublon", "désigne le même enregistrement qu'une autre ligne du fichier"),
            Map.entry("existe", "désigne un enregistrement qui existe déjà avec d'autres valeurs"),
            Map.entry("modifie-depuis", "désigne un enregistrement modifié dans l'application depuis la dernière reprise"),
            Map.entry("etat-modifie", "changerait l'état d'un enregistrement existant"),
            Map.entry("etat-non-admis", "donne un état que la reprise n'admet pas"),
            Map.entry("etat-clos", "désigne un enregistrement dans un état qui ne se modifie plus"),
            Map.entry("attribute-not-writable", "ne se remplace pas"));

    /** Messages fixes des refus d'une ligne qui ne portent pas sur un membre. */
    private static final Map<String, String> MESSAGES_DE_LIGNE = Map.of(
            "forbidden", "l'écriture de cette ligne est refusée (droits ou règles de l'organisation)",
            "hors-de-toute-portee", "l'enregistrement n'aurait aucune structure : seule une portée « toutes les structures » le verrait",
            "circuit-sans-approbateur", "une étape du circuit d'approbation à ouvrir n'a aucun approbateur",
            "circuit-franchi", "une étape du circuit d'approbation à ouvrir se passerait dès l'ouverture",
            "reference-absente", "la référence séquentielle reste vide : elle est attribuée par une transition que la reprise ne franchit pas",
            "cycle", "les lignes se désignent les unes les autres");

    private final Moteur moteur;
    private volatile boolean fermeeALEssai;
    private volatile Instant fin;
    private volatile String motif;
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

    /** L'entité est-elle visée par une reprise (sa fiche porte alors {@code _import}) ? */
    public boolean entiteVisee(String ref) {
        return entitesVisees().contains(ref);
    }

    /** Entités visées par une reprise, dans l'ordre du modèle. */
    public List<String> entitesVisees() {
        Set<String> visees = entitesVisees;
        if (visees == null) {
            visees = new LinkedHashSet<>();
            for (Map<String, Object> r : modele().imports().values()) {
                visees.add((String) r.get("entity"));
            }
            entitesVisees = visees;
        }
        return List.copyOf(visees);
    }

    /** À l'essai : fenêtre fermée ({@code importClosed} de {@code POST /api/essai/reinitialiser}) ou ouverte. */
    public void fermerALEssai(boolean fermee) {
        this.fermeeALEssai = fermee;
    }

    /**
     * Fenêtre lue de la configuration : fin ({@link #PROPRIETE_FENETRE}, date-heure ISO 8601 avec fuseau) et motif
     * ({@link #PROPRIETE_MOTIF}, texte libre de l'exploitant). Une fin absente, sans fuseau ou illisible laisse la
     * fenêtre fermée (son instant dépendrait de l'horloge de la machine). Rend la phrase à journaliser au démarrage.
     */
    public String reglerFenetre(String brut, String motifLu) {
        Instant lue = finDeFenetre(brut);
        this.fin = lue;
        this.motif = motifLu == null || motifLu.isBlank() ? null : motifLu.trim();
        if (lue != null) {
            return "Reprise de données ouverte jusqu'au " + iso(lue) + " (" + PROPRIETE_FENETRE + ")" + (motif == null ? "" : " : " + motif);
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

    /**
     * Fenêtre : {@code { open, until, reason }}. À l'essai, ouverte sauf {@code importClosed}, sans fin ni motif ;
     * hors de l'essai, jusqu'à l'instant configuré, avec le motif de l'exploitant.
     */
    public Map<String, Object> fenetre() {
        Map<String, Object> f = new LinkedHashMap<>();
        if (moteur.modeEssai()) {
            f.put("open", !fermeeALEssai);
            f.put("until", null);
            f.put("reason", null);
            return f;
        }
        Instant lue = fin;
        f.put("open", lue != null && moteur.maintenant().isBefore(lue));
        f.put("until", lue == null ? null : iso(lue));
        f.put("reason", motif);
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

    /** Une reprise du modèle résolu. */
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

        List<String> match() {
            return textes(r.get("match"));
        }

        /** Membres repris : ceux des colonnes, puis ceux des valeurs fixes ; membre → colonne ({@code null} : valeur fixe). */
        Map<String, String> membres() {
            Map<String, String> m = new LinkedHashMap<>();
            objet(r.get("columns")).forEach((colonne, c) -> m.put((String) objet(c).get("member"), colonne));
            objet(r.get("constants")).keySet().forEach(nom -> m.putIfAbsent(nom, null));
            return m;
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

    /** Contrôle 2 de la section 7, première partie : un rôle de la session cite la reprise. */
    private void exigerRubrique(Session session, Definition d) {
        if (!permises(session).contains(d.id())) {
            throw Probleme.interdit("vous ne pouvez pas lancer la reprise « " + d.libelle() + " »");
        }
    }

    /**
     * Contrôle 2 de la section 7, suite : un rôle de la session, sans {@code for}, de portée {@code all} s'il en porte une
     * et sans {@code filter} sur l'entité, a {@code write} avec {@code create} (et {@code update} si {@code onExisting}
     * vaut {@code update}) ; puis chaque membre repris, hors membre d'état cité par {@code states}, membre
     * {@code readOnly} du domaine et référence séquentielle, est en écriture pour la session.
     */
    private void exigerDroits(Session session, Definition d) {
        Entite e = modele().entite(d.entite());
        boolean admis = false;
        for (String role : session.roles()) {
            RoleModule def = modele().rolesDeModule().get(role);
            RoleModule.Droits droits = def == null ? null : def.entites().get(d.entite());
            if (droits == null || def.pour() != null || (def.portee() != null && !def.portee().tout()) || droits.filtre() != null) {
                continue;
            }
            if (droits.acces() == NiveauAcces.WRITE && droits.creer() && (!d.misesAJour() || droits.modifier())) {
                admis = true;
                break;
            }
        }
        if (!admis) {
            throw Probleme.interdit("vous ne pouvez pas écrire les " + e.pluriel().toLowerCase(java.util.Locale.ROOT) + " de la reprise « " + d.libelle() + " »");
        }
        Set<String> etats = objet(d.r().get("states")).keySet();
        List<RoleSur> createurs = moteur.rolesSur(session, d.entite()).stream().filter(r -> r.droits().creer()).toList();
        for (Map.Entry<String, String> repris : d.membres().entrySet()) {
            Membre m = e.membre(repris.getKey());
            if (m == null || m.lectureSeule() || m.formatDeSequence() != null || etats.contains(repris.getKey())) {
                continue;
            }
            NiveauAcces n = NiveauAcces.NONE;
            for (RoleSur role : createurs) {
                NiveauAcces duRole = Acces.niveauDe(role.droits(), repris.getKey());
                n = duRole.compareTo(n) > 0 ? duRole : n;
            }
            if (n != NiveauAcces.WRITE) {
                String colonne = repris.getValue();
                throw new Probleme(403, "attribute-not-writable", (colonne != null ? "la colonne « " + colonne + " » remplit" : "la reprise remplit")
                        + " « " + m.libelle() + " », qui ne se saisit pas");
            }
        }
    }

    private void exigerFenetre() {
        if (!ouverte()) {
            throw new Probleme(409, "import-closed", "la reprise de données est fermée : l'exploitant l'ouvre pour la mise en service");
        }
    }

    /** Octets du fichier reçu (multipart, champ file) : 400 sans lui, 413 au-delà de 10 Mio. */
    private static byte[] fichierRecu(byte[] fichier) {
        if (fichier == null) {
            throw Probleme.mauvaiseRequete("le fichier se dépose en multipart/form-data, champ file");
        }
        if (fichier.length > LectureDuLot.TAILLE_MAX) {
            throw new Probleme(413, "too-large", "le fichier dépasse 10 Mio");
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
            throw new Probleme(409, "import-busy", "un autre lot de cette reprise est en cours de contrôle ou d'écriture : réessayez quand il sera terminé");
        }
    }

    // ---------------------------------------------------------------- lecture et conversions

    /** Description de conversion d'une colonne ({@link Conversions}) pour un membre du modèle résolu. */
    private Map<String, Object> descripteur(Entite e, Map<String, Object> colonne) {
        Membre m = e.membre((String) colonne.get("member"));
        Map<String, Object> d = new LinkedHashMap<>();
        if (m.estRelation()) {
            Entite cible = modele().entite(m.cible());
            Membre cle = cible.cle() == null ? null : cible.membre(cible.cle());
            TypeAttribut t = cle == null ? null : cle.type();
            d.put("type", m.versUn() ? "relation" : "relations");
            d.put("key", t == TypeAttribut.INTEGER ? "integer" : t == TypeAttribut.DATE ? "date" : "text");
        } else if (m.type() == TypeAttribut.ENUM) {
            d.put("type", "enum");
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
            d.put("type", m.type() == null ? "text" : m.type().code());
        }
        for (String f : FORMATS) {
            if (colonne.containsKey(f)) {
                d.put(f, colonne.get(f));
            }
        }
        return d;
    }

    /** Lit le fichier ou rend l'erreur de lot (422, code de l'erreur). */
    private LectureDuLot.Lot lire(Definition d, byte[] octets) {
        try {
            return LectureDuLot.lire(octets, objet(d.r().get("source")), List.copyOf(objet(d.r().get("columns")).keySet()), LectureDuLot.LIGNES_MAX);
        } catch (ErreurDeLot e) {
            throw new Probleme(422, e.code(), e.getMessage());
        }
    }

    // ---------------------------------------------------------------- index des clés métier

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
        List<Map<String, Object>> trouvees = jdbc().query("SELECT l.\"reprise\", l.\"lot\", l.\"issue\", l.\"correction_close\", r.\"applique_le\", r.\"par\", "
                + "r.\"par_libelle\", r.\"libelle\" FROM " + LIGNES + " l JOIN " + LOTS + " r ON r.\"id\" = l.\"lot\" WHERE l.\"enregistrement\" = ? AND l.\"entite\" = ?"
                + " AND l.\"appliquee\" AND l.\"issue\" IN ('created', 'updated') ORDER BY l.\"rang\" DESC LIMIT 1", (x, n) -> {
                    Map<String, Object> marque = new LinkedHashMap<>();
                    String reprise = x.getString("reprise");
                    Map<String, Object> def = modele().imports().get(reprise);
                    marque.put("import", reprise);
                    marque.put("label", def != null ? def.get("label") : x.getString("libelle"));
                    marque.put("run", x.getString("lot"));
                    marque.put("outcome", x.getBoolean("correction_close") ? "corrected" : x.getString("issue"));
                    marque.put("at", instantLu(x, "applique_le"));
                    marque.put("by", personne(x.getString("par"), x.getString("par_libelle")));
                    return marque;
                }, Identifiants.uuid(id), ref);
        return trouvees.isEmpty() ? null : trouvees.get(0);
    }

    /** Dernière écriture d'un enregistrement par un lot appliqué : reprise et version écrite. */
    private record DerniereEcriture(String reprise, Integer version) {
    }

    /** Dernières écritures des enregistrements d'une entité par un lot appliqué, en une requête. */
    private Map<String, DerniereEcriture> dernieresEcritures(String ref) {
        Map<String, DerniereEcriture> dernieres = new HashMap<>();
        jdbc().query("SELECT DISTINCT ON (\"enregistrement\") \"enregistrement\", \"reprise\", \"version\" FROM " + LIGNES
                + " WHERE \"entite\" = ? AND \"appliquee\" AND \"enregistrement\" IS NOT NULL AND \"issue\" IN ('created', 'updated')"
                + " ORDER BY \"enregistrement\", \"rang\" DESC", (org.springframework.jdbc.core.RowCallbackHandler) x -> dernieres.put(x.getString("enregistrement"),
                        new DerniereEcriture(x.getString("reprise"), (Integer) x.getObject("version"))), ref);
        return dernieres;
    }

    /** En-tête d'un lot, tel que le garde {@code defar_reprise}. */
    private static final class Lot {
        String id;
        String reprise;
        String libelle;
        String entite;
        String statut;
        String par;
        String parLibelle;
        String controleLe;
        String appliqueLe;
        String rejeteLe;
        String fenetreJusqua;
        String sha256;
        long taille;
        int lignes;
        String modeleSha256;
        String declarationSha256;
        String planSha256;
        List<Object> plan;
        Map<String, Object> comptes;
        List<Object> colonnesIgnorees;
        List<Object> exemptions;

        int refusees() {
            return comptes.get("rejected") instanceof Number n ? n.intValue() : 0;
        }
    }

    private static Lot lot(ResultSet x) throws SQLException {
        Lot l = new Lot();
        l.id = x.getString("id");
        l.reprise = x.getString("reprise");
        l.libelle = x.getString("libelle");
        l.entite = x.getString("entite");
        l.statut = x.getString("statut");
        l.par = x.getString("par");
        l.parLibelle = x.getString("par_libelle");
        l.controleLe = instantLu(x, "controle_le");
        l.appliqueLe = instantLu(x, "applique_le");
        l.rejeteLe = instantLu(x, "rejete_le");
        l.fenetreJusqua = fenetreLue(x);
        l.sha256 = x.getString("fichier_sha256");
        l.taille = x.getLong("fichier_taille");
        l.lignes = x.getInt("fichier_lignes");
        l.modeleSha256 = x.getString("modele_sha256");
        l.declarationSha256 = x.getString("declaration_sha256");
        l.planSha256 = x.getString("plan_sha256");
        l.plan = liste(Json.lire(x.getString("plan")));
        l.comptes = objet(Json.lire(x.getString("comptes")));
        l.colonnesIgnorees = liste(Json.lire(x.getString("colonnes_ignorees")));
        l.exemptions = liste(Json.lire(x.getString("exemptions")));
        return l;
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
        String outcome;
        final List<Map<String, Object>> errors = new ArrayList<>();
        final List<Map<String, Object>> warnings = new ArrayList<>();
        Map<String, Object> valeurs = new LinkedHashMap<>();
        String record;
        boolean existant;
        /** Version lue d'un enregistrement existant (plan : mise à jour et inchangée). */
        Integer versionAvant;
        /** Version écrite (marque d'une ligne créée ou mise à jour d'un lot appliqué). */
        Integer versionEcrite;
        boolean correctionClose;

        Item(int line) {
            this.line = line;
        }

        String issue() {
            return errors.isEmpty() ? outcome : "rejected";
        }
    }

    /**
     * Écrit (ou réécrit) le lot et ses lignes, dans la transaction en cours, hors du point de reprise du jugement. Une
     * ligne created ne cite son enregistrement que dans un lot appliqué (dans un lot contrôlé, il n'existe pas).
     */
    private void journaliser(Lot lot, List<Item> items, boolean applique) {
        JdbcTemplate jdbc = jdbc();
        jdbc.update("INSERT INTO " + LOTS + " (" + COLONNES_DU_LOT + ") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CAST(? AS jsonb),"
                + " CAST(? AS jsonb), CAST(? AS jsonb), CAST(? AS jsonb))"
                + " ON CONFLICT (\"id\") DO UPDATE SET \"statut\" = EXCLUDED.\"statut\", \"applique_le\" = EXCLUDED.\"applique_le\","
                + " \"rejete_le\" = EXCLUDED.\"rejete_le\", \"plan\" = EXCLUDED.\"plan\", \"comptes\" = EXCLUDED.\"comptes\"",
                Identifiants.uuid(lot.id), lot.reprise, lot.libelle, lot.entite, lot.statut, lot.par, lot.parLibelle == null ? "" : lot.parLibelle,
                instant(lot.controleLe), instant(lot.appliqueLe), instant(lot.rejeteLe), lot.fenetreJusqua == null ? null : OffsetDateTime.parse(lot.fenetreJusqua),
                lot.sha256, lot.taille, lot.lignes, lot.modeleSha256, lot.declarationSha256, lot.planSha256, Json.ecrire(lot.plan), Json.ecrire(lot.comptes),
                Json.ecrire(lot.colonnesIgnorees), Json.ecrire(lot.exemptions));
        jdbc.update("DELETE FROM " + LIGNES + " WHERE \"lot\" = ?", Identifiants.uuid(lot.id));
        List<Object[]> lignes = new ArrayList<>(items.size());
        for (Item it : items) {
            String issue = it.issue();
            boolean designe = it.record != null && (applique ? !"rejected".equals(issue) || it.existant : !"created".equals(issue) && (!"rejected".equals(issue) || it.existant));
            boolean ecrit = applique && ("created".equals(issue) || "updated".equals(issue));
            lignes.add(new Object[] {Identifiants.uuid(Identifiants.nouveau()), Identifiants.uuid(lot.id), lot.reprise, lot.entite, it.line, issue,
                designe ? Identifiants.uuid(it.record) : null, ecrit ? it.versionEcrite : null, Json.ecrire(it.errors), Json.ecrire(it.warnings),
                it.correctionClose && "updated".equals(issue), applique});
        }
        jdbc.batchUpdate("INSERT INTO " + LIGNES + " (\"id\", \"lot\", \"reprise\", \"entite\", \"ligne\", \"issue\", \"enregistrement\", \"version\","
                + " \"erreurs\", \"avertissements\", \"correction_close\", \"appliquee\") VALUES (?, ?, ?, ?, ?, ?, ?, ?, CAST(? AS jsonb), CAST(? AS jsonb), ?, ?)",
                lignes);
    }

    /** Comptes par colonne d'un lot : en-tête → {@code { errors, warnings }} (lignes qui en portent au moins un sur la colonne). */
    private Map<String, Object> comptesParColonne(String idLot) {
        Map<String, Object> comptes = new LinkedHashMap<>();
        jdbc().query("SELECT t.x->>'column' AS colonne, count(DISTINCT l.\"id\") FILTER (WHERE t.n = 'e') AS erreurs,"
                + " count(DISTINCT l.\"id\") FILTER (WHERE t.n = 'w') AS avertissements, min(l.\"rang\") AS premier FROM " + LIGNES + " l"
                + " CROSS JOIN LATERAL (SELECT 'e' AS n, e AS x FROM jsonb_array_elements(l.\"erreurs\") e"
                + " UNION ALL SELECT 'w', w FROM jsonb_array_elements(l.\"avertissements\") w) t"
                + " WHERE l.\"lot\" = ? AND t.x->>'column' IS NOT NULL GROUP BY 1 ORDER BY premier, 1",
                (org.springframework.jdbc.core.RowCallbackHandler) x -> {
                    Map<String, Object> c = new LinkedHashMap<>();
                    c.put("errors", x.getInt("erreurs"));
                    c.put("warnings", x.getInt("avertissements"));
                    comptes.put(x.getString("colonne"), c);
                }, Identifiants.uuid(idLot));
        return comptes;
    }

    /** En-tête d'un lot tel que le rend l'API (forme de {@code servirLot} de la référence, sans ses lignes). */
    private Map<String, Object> entete(Lot lot) {
        Map<String, Object> e = new LinkedHashMap<>();
        e.put("id", lot.id);
        e.put("import", lot.reprise);
        e.put("label", lot.libelle);
        e.put("entity", lot.entite);
        e.put("status", lot.statut);
        e.put("by", personne(lot.par, lot.parLibelle));
        e.put("checkedAt", lot.controleLe);
        e.put("appliedAt", lot.appliqueLe);
        e.put("windowUntil", lot.fenetreJusqua);
        Map<String, Object> fichier = new LinkedHashMap<>();
        fichier.put("sha256", lot.sha256);
        fichier.put("size", lot.taille);
        fichier.put("lines", lot.lignes);
        e.put("file", fichier);
        e.put("model", lot.modeleSha256);
        e.put("declaration", lot.declarationSha256);
        e.put("plan", Map.of("sha256", lot.planSha256));
        e.put("counts", lot.comptes);
        e.put("ignoredColumns", lot.colonnesIgnorees);
        e.put("exemptions", lot.exemptions);
        if (lot.rejeteLe != null) {
            e.put("rejectedAt", lot.rejeteLe);
        }
        e.put("columns", comptesParColonne(lot.id));
        return e;
    }

    /** Ligne du compte rendu telle que la rend l'API. */
    private static Map<String, Object> ligneServie(ResultSet x) throws SQLException {
        Map<String, Object> l = new LinkedHashMap<>();
        l.put("line", x.getInt("ligne"));
        l.put("outcome", x.getString("issue"));
        if (x.getString("enregistrement") != null) {
            l.put("record", x.getString("enregistrement"));
        }
        if (x.getBoolean("correction_close")) {
            l.put("closedCorrection", true);
        }
        List<Object> erreurs = liste(Json.lire(x.getString("erreurs")));
        List<Object> avertissements = liste(Json.lire(x.getString("avertissements")));
        if (!erreurs.isEmpty()) {
            l.put("errors", erreurs);
        }
        if (!avertissements.isEmpty()) {
            l.put("warnings", avertissements);
        }
        return l;
    }

    /**
     * Lot tel que le rend l'API : en-tête, comptes, et une page de ses lignes ({@code outcome} : {@code rejected} par
     * défaut, qui montre aussi les lignes avec un avertissement ; {@code column} : lignes qui portent une remarque sur
     * cette colonne).
     */
    private Map<String, Object> servirLot(Lot lot, Map<String, String> requete) {
        // Sans outcome : les lignes refusées et celles qui portent un avertissement ; warnings : ces dernières seules.
        String issue = requete.get("outcome") == null || requete.get("outcome").isEmpty() ? null : requete.get("outcome");
        if (issue != null && !"all".equals(issue) && !"warnings".equals(issue) && !ISSUES.contains(issue)) {
            throw Probleme.mauvaiseRequete("outcome : created, updated, unchanged, rejected, warnings, all");
        }
        List<Object> parametres = new ArrayList<>();
        parametres.add(Identifiants.uuid(lot.id));
        StringBuilder condition = new StringBuilder();
        if (issue == null) {
            condition.append(" AND (\"issue\" = 'rejected' OR jsonb_array_length(\"avertissements\") > 0)");
        } else if ("warnings".equals(issue)) {
            condition.append(" AND jsonb_array_length(\"avertissements\") > 0");
        } else if (!"all".equals(issue)) {
            condition.append(" AND \"issue\" = ?");
            parametres.add(issue);
        }
        String colonne = requete.get("column");
        if (colonne != null && !colonne.isEmpty()) {
            condition.append(" AND (EXISTS (SELECT 1 FROM jsonb_array_elements(\"erreurs\") x WHERE x->>'column' = ?)"
                    + " OR EXISTS (SELECT 1 FROM jsonb_array_elements(\"avertissements\") x WHERE x->>'column' = ?))");
            parametres.add(colonne);
            parametres.add(colonne);
        }
        int size = Math.min(Math.max(Lecture.nombre(requete.get("size"), TAILLE_PAR_DEFAUT), 1), TAILLE_MAXIMALE);
        int page = Math.max(Lecture.nombre(requete.get("page"), 1), 1);
        Long total = jdbc().queryForObject("SELECT count(*) FROM " + LIGNES + " WHERE \"lot\" = ?" + condition, Long.class, parametres.toArray());
        List<Object> tranche = new ArrayList<>(parametres);
        tranche.add(size);
        tranche.add((long) (page - 1) * size);
        List<Map<String, Object>> items = jdbc().query("SELECT \"ligne\", \"issue\", \"enregistrement\", \"correction_close\", \"erreurs\", \"avertissements\" FROM "
                + LIGNES + " WHERE \"lot\" = ?" + condition + " ORDER BY \"rang\" LIMIT ? OFFSET ?", (x, n) -> ligneServie(x), tranche.toArray());
        Map<String, Object> sortie = entete(lot);
        sortie.put("items", items);
        sortie.put("page", page);
        sortie.put("size", size);
        sortie.put("total", total == null ? 0 : total);
        return sortie;
    }

    // ---------------------------------------------------------------- jugement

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
        private final transient List<Map<String, Object>> ecarts;

        Refus(Rendu rendu, List<Map<String, Object>> ecarts) {
            super(null, null, false, false);
            this.rendu = rendu;
            this.ecarts = ecarts;
        }
    }

    /** Ce que rend le jugement d'un fichier : lignes jugées, plan, comptes, colonnes ignorées. */
    private record Rendu(List<Item> items, List<Object> plan, Map<String, Object> comptes, List<Object> ignorees) {
        int refusees() {
            return ((Number) comptes.get("rejected")).intValue();
        }
    }

    /** Ce que le jugement d'un lot garde d'une ligne à l'autre. */
    private final class Jugement {
        final Session session;
        final Definition d;
        final Entite e;
        final Map<String, String> colonneDe;
        final Map<String, Object> etatsAdmis;
        final Set<String> champsEtat = new LinkedHashSet<>();
        final List<String> chemin;
        final Validation.Exemptions exemptions;
        final IndexDesCles cles = new IndexDesCles();
        final Map<String, String> identites = new HashMap<>();
        final String lotId;
        Map<String, DerniereEcriture> dernieres;

        Jugement(Session session, Definition d, String lotId) {
            this.session = session;
            this.d = d;
            this.e = modele().entite(d.entite());
            this.colonneDe = d.membres();
            this.etatsAdmis = objet(d.r().get("states"));
            for (Map<String, Object> w : moteur.workflowsDe(e.ref())) {
                champsEtat.add((String) w.get("stateField"));
            }
            this.chemin = moteur.cloisonnement().cheminDe(e.ref());
            Map<String, Object> exempt = objet(d.r().get("exempt"));
            this.exemptions = new Validation.Exemptions(Set.copyOf(textes(exempt.get("notInPast"))), Set.copyOf(textes(exempt.get("rules"))));
            this.lotId = lotId;
        }

        /** Erreur d'une ligne sur un membre : colonne qui le remplit, chemin, code, message fixe. */
        Map<String, Object> erreurSur(String nom, String code, String message) {
            Membre m = nom == null ? null : e.membre(nom);
            String libelle = m != null ? m.libelle() : String.valueOf(nom);
            String texte = MESSAGES.containsKey(code) ? "« " + libelle + " » " + MESSAGES.get(code)
                    : message != null ? message : "« " + libelle + " » : contrôle non respecté";
            return remarque(colonneDe.get(nom), nom == null ? "" : nom, code, texte);
        }

        Map<String, Object> erreurSur(String nom, String code) {
            return erreurSur(nom, code, null);
        }
    }

    /** Remarque d'une ligne : {@code { column, path, code, message }} (column omise si aucune colonne ne porte le membre). */
    private static Map<String, Object> remarque(String column, String path, String code, String message) {
        Map<String, Object> e = new LinkedHashMap<>();
        if (column != null && !column.isEmpty()) {
            e.put("column", column);
        }
        e.put("path", path);
        e.put("code", code);
        e.put("message", message);
        return e;
    }

    /** Refus d'une ligne qui ne porte pas sur un membre. */
    private static Map<String, Object> erreurDeLigne(String code, String message) {
        return remarque(null, "", code, MESSAGES_DE_LIGNE.containsKey(code) ? MESSAGES_DE_LIGNE.get(code) : message != null ? message : "ligne refusée");
    }

    /**
     * Juge toutes les lignes d'un fichier dans la transaction en cours (annulée par l'appelant pour un contrôle à blanc) :
     * conversions, identité, existant, états, écriture avec les contrôles d'une création ou d'une modification, référence
     * séquentielle, circuits. Chaque ligne derrière un point de reprise.
     */
    private Rendu juger(Jugement j, LectureDuLot.Lot lu) {
        Entite e = j.e;
        Definition d = j.d;
        List<String> match = d.match();
        Map<String, Object> constantes = objet(d.r().get("constants"));

        // 1. Conversions, puis valeurs fixes.
        List<Item> items = new ArrayList<>();
        for (LectureDuLot.Ligne l : lu.lignes()) {
            Item item = new Item(l.numero());
            items.add(item);
            if (l.refusee()) {
                item.errors.add(erreurDeLigne(l.erreur(), l.message()));
                continue;
            }
            objet(d.r().get("columns")).forEach((colonne, c) -> {
                Map<String, Object> decl = objet(c);
                String membre = (String) decl.get("member");
                String brute = l.cellules().get(colonne);
                Conversions.Resultat r = Conversions.convertir(brute == null ? null : Cellule.texte(brute), descripteur(e, decl), moteur.fuseau, false);
                if (r.refuse()) {
                    item.errors.add(remarque(colonne, membre, "conversion", "« " + colonne + " » : " + r.erreur()));
                } else {
                    item.valeurs.put(membre, r.valeur());
                }
            });
            constantes.forEach(item.valeurs::put);
        }

        // 2. Identité : membres de match tous renseignés ; deux lignes de même identité sont refusées toutes les deux.
        Map<String, List<Item>> parIdentite = new LinkedHashMap<>();
        for (Item item : items) {
            if (!item.errors.isEmpty()) {
                continue;
            }
            List<String> manquants = match.stream().filter(n -> Moteur.vide(item.valeurs.get(n))).toList();
            if (!manquants.isEmpty()) {
                manquants.forEach(n -> item.errors.add(j.erreurSur(n, "required")));
                continue;
            }
            parIdentite.computeIfAbsent(cleDIndex(identite(item.valeurs, match)), k -> new ArrayList<>()).add(item);
        }
        for (List<Item> memes : parIdentite.values()) {
            if (memes.size() > 1) {
                memes.forEach(item -> item.errors.add(j.erreurSur(match.get(0), "doublon")));
            }
        }

        // Index bâtis avant toute écriture, hors de tout point de reprise : clés métier des cibles, identités, marques.
        Set<String> cibles = new LinkedHashSet<>();
        cibles.add(e.ref());
        for (String nom : j.colonneDe.keySet()) {
            Membre m = e.membre(nom);
            if (m != null && m.estRelation()) {
                cibles.add(m.cible());
            }
        }
        cibles.forEach(j.cles::table);
        for (Map<String, Object> x : moteur.magasin.enregistrements(new Requete(modele(), e))) {
            if (!Moteur.supprime(x)) {
                j.identites.put(cleDIndex(identite(x, match)), (String) x.get(Magasin.ID));
            }
        }
        j.dernieres = dernieresEcritures(e.ref());

        // 3 à 8. Lignes jugées dans un ordre où une ligne qui en désigne une autre par une relation vers l'entité même
        // passe après elle ; les lignes qui se désignent en boucle sont refusées (cycle).
        for (Object[] place : ordonner(j, items)) {
            Item item = (Item) place[0];
            if (place[1] != null) {
                @SuppressWarnings("unchecked")
                Map<String, Object> cycle = (Map<String, Object>) place[1];
                item.errors.add(cycle);
                continue;
            }
            if (!item.errors.isEmpty()) {
                continue;
            }
            try {
                moteur.magasin.pointDeReprise(() -> {
                    try {
                        jugerLigne(j, item);
                    } catch (Probleme p) {
                        if ("validation".equals(p.code())) {
                            rapporter(j, item, p.erreurs());
                        } else {
                            item.errors.add(erreurDeLigne("attribute-not-writable".equals(p.code()) ? "forbidden" : p.code(), null));
                        }
                    } catch (DuplicateKeyException concurrente) {
                        // Une écriture concurrente a pris une valeur unique entre le contrôle de la ligne et son écriture
                        // (SQLSTATE 23505 seulement : toute autre erreur de la base remonte et annule le lot).
                        item.errors.add(erreurDeLigne("unique", "une valeur unique de la ligne vient d'être prise par une autre écriture"));
                    }
                    if (!item.errors.isEmpty()) {
                        throw new Annulation();
                    }
                    return null;
                });
            } catch (Annulation annulee) {
                if (!item.existant) {
                    item.record = null;
                }
            }
        }

        List<Object> plan = new ArrayList<>();
        Map<String, Object> comptes = new LinkedHashMap<>();
        for (String k : List.of("created", "updated", "unchanged", "rejected", "warnings")) {
            comptes.put(k, 0);
        }
        for (Item it : items) {
            String issue = it.issue();
            comptes.merge(issue, 1, (a, b) -> (Integer) a + (Integer) b);
            if (!it.warnings.isEmpty()) {
                comptes.merge("warnings", 1, (a, b) -> (Integer) a + (Integer) b);
            }
            boolean cible = "updated".equals(issue) || "unchanged".equals(issue);
            Map<String, Object> p = new LinkedHashMap<>();
            p.put("line", it.line);
            p.put("outcome", issue);
            p.put("entity", e.ref());
            p.put("record", cible ? it.record : null);
            p.put("version", cible ? it.versionAvant : null);
            plan.add(p);
        }
        return new Rendu(items, plan, comptes, new ArrayList<>(lu.ignorees()));
    }

    /** Erreurs de validation d'un enregistrement écrit, rapportées aux colonnes, avec leurs messages fixes. */
    private static void rapporter(Jugement j, Item item, List<Map<String, Object>> erreurs) {
        for (Map<String, Object> x : erreurs) {
            String path = x.get("path") instanceof String p ? p : "";
            String code = (String) x.get("code");
            String message = (String) x.get("message");
            item.errors.add(path.isEmpty() ? erreurDeLigne(code, message) : j.erreurSur(path, code, message));
        }
    }

    private static List<Object> identite(Map<String, Object> valeurs, List<String> match) {
        List<Object> identite = new ArrayList<>();
        match.forEach(n -> identite.add(valeurs.get(n)));
        return identite;
    }

    /** Clé d'index d'une liste de valeurs. */
    private static String cleDIndex(List<Object> valeurs) {
        return Json.ecrire(valeurs);
    }

    /**
     * Ordre d'écriture des lignes : une ligne dont une relation vers l'entité même désigne, par sa clé métier, une autre
     * ligne du fichier passe après elle. Une boucle refuse les lignes qui la forment (cycle). Rend [ligne, erreur ou null].
     */
    private List<Object[]> ordonner(Jugement j, List<Item> items) {
        Entite e = j.e;
        List<String> relations = e.membres().values().stream()
                .filter(m -> m.estRelation() && m.versUn() && e.ref().equals(m.cible()) && j.colonneDe.containsKey(m.nom())).map(Membre::nom).toList();
        List<Object[]> resultat = new ArrayList<>();
        if (relations.isEmpty() || e.cle() == null) {
            items.forEach(item -> resultat.add(new Object[] {item, null}));
            return resultat;
        }
        Map<String, Item> parCle = new HashMap<>();
        for (Item item : items) {
            String c = !item.errors.isEmpty() ? null : Cles.de(e, item.valeurs.get(e.cle()));
            if (c != null) {
                parCle.put(c, item);
            }
        }
        List<Item> ordonnees = new ArrayList<>();
        Map<Item, String> etat = new IdentityHashMap<>();
        Set<Item> enCycle = java.util.Collections.newSetFromMap(new IdentityHashMap<>());
        for (Item item : items) {
            visiter(item, new ArrayList<>(), relations, parCle, etat, enCycle, ordonnees, e);
        }
        for (Item item : ordonnees) {
            Map<String, Object> cycle = null;
            if (enCycle.contains(item) && item.errors.isEmpty()) {
                cycle = j.erreurSur(relations.get(0), "cycle");
                cycle.put("message", MESSAGES_DE_LIGNE.get("cycle"));
            }
            resultat.add(new Object[] {item, cycle});
        }
        return resultat;
    }

    private static void visiter(Item item, List<Item> pile, List<String> relations, Map<String, Item> parCle, Map<Item, String> etat, Set<Item> enCycle,
            List<Item> ordonnees, Entite e) {
        if ("fait".equals(etat.get(item))) {
            return;
        }
        if ("en-cours".equals(etat.get(item))) {
            int i = 0;
            while (pile.get(i) != item) {
                i++;
            }
            enCycle.addAll(pile.subList(i, pile.size()));
            return;
        }
        etat.put(item, "en-cours");
        pile.add(item);
        if (item.errors.isEmpty()) {
            for (String nom : relations) {
                Item dep = parCle.get(Cles.de(e, item.valeurs.get(nom)));
                if (dep != null && dep != item) {
                    visiter(dep, pile, relations, parCle, etat, enCycle, ordonnees, e);
                }
            }
        }
        pile.remove(pile.size() - 1);
        etat.put(item, "fait");
        ordonnees.add(item);
    }

    /** Relations résolues (clé métier → identifiant) ; {@code null} si une clé est introuvable (une erreur par relation, toutes signalées d'un coup). */
    private Map<String, Object> resoudre(Jugement j, Item item) {
        Map<String, Object> valeurs = new LinkedHashMap<>(item.valeurs);
        boolean complet = true;
        for (Map.Entry<String, Object> v : item.valeurs.entrySet()) {
            Membre m = j.e.membre(v.getKey());
            if (m == null || !m.estRelation() || v.getValue() == null) {
                continue;
            }
            Entite cible = modele().entite(m.cible());
            List<Object> cles = v.getValue() instanceof List<?> l ? new ArrayList<>(l) : List.of(v.getValue());
            List<Object> ids = new ArrayList<>();
            for (Object cle : cles) {
                String canonique = Cles.de(cible, cle);
                String id = j.cles.trouver(cible.ref(), canonique != null ? canonique : cle instanceof String t ? t : String.valueOf(cle));
                if (id == null) {
                    item.errors.add(j.erreurSur(v.getKey(), "reference"));
                    break;
                }
                ids.add(id);
            }
            if (ids.size() == cles.size()) {
                valeurs.put(v.getKey(), v.getValue() instanceof List<?> ? ids : ids.get(0));
            } else {
                complet = false;
            }
        }
        return complet ? valeurs : null;
    }

    /** Juge et écrit une ligne (création, inchangée, mise à jour ou refus) ; remplit l'item. */
    private void jugerLigne(Jugement j, Item item) {
        Map<String, Object> valeurs = resoudre(j, item);
        if (valeurs == null) {
            return;
        }
        String idExistant = j.identites.get(cleDIndex(identite(valeurs, j.d.match())));
        Map<String, Object> existant = idExistant == null ? null : moteur.magasin.lire(j.e, idExistant);
        if (existant != null && !Moteur.supprime(existant)) {
            traiterExistant(j, item, existant, valeurs);
        } else {
            creer(j, item, valeurs);
        }
    }

    /** Valeur par défaut d'un membre, évaluée avec la session du système (décision 5), ou vide. */
    private Object defaut(Entite e, Membre m, Map<String, Object> brouillon) {
        Object d = moteur.ecriture().defaut(e, m, brouillon, Session.SYSTEME);
        if (d != Ecriture.ABSENT && d != null) {
            return d;
        }
        return m.estRelation() && !m.versUn() ? new ArrayList<>() : null;
    }

    private static boolean memeValeur(Membre m, Object a, Object b) {
        if (m != null && m.estRelation() && !m.versUn()) {
            List<String> x = new ArrayList<>(liste(a).stream().map(String::valueOf).toList());
            List<String> y = new ArrayList<>(liste(b).stream().map(String::valueOf).toList());
            java.util.Collections.sort(x);
            java.util.Collections.sort(y);
            return x.equals(y);
        }
        return Moteur.memeJson(a, b);
    }

    private static Integer version(Map<String, Object> enr) {
        return enr.get(Magasin.VERSION) instanceof Number n ? n.intValue() : null;
    }

    private void traiterExistant(Jugement j, Item item, Map<String, Object> avant, Map<String, Object> recues) {
        Entite e = j.e;
        Definition d = j.d;
        String premier = d.match().get(0);
        item.record = (String) avant.get(Magasin.ID);
        item.existant = true;
        item.versionAvant = version(avant);
        // Valeurs effectives, celles qu'écrirait une création : une cellule vide vaut la valeur par défaut (session du
        // système) ; une référence séquentielle vide garde le numéro attribué.
        Map<String, Object> brouillon = new LinkedHashMap<>(avant);
        brouillon.putAll(recues);
        Map<String, Object> valeurs = new LinkedHashMap<>();
        for (Map.Entry<String, Object> r : recues.entrySet()) {
            Membre m = e.membre(r.getKey());
            if (!Moteur.vide(r.getValue())) {
                valeurs.put(r.getKey(), r.getValue());
            } else if (!(m.estAttribut() && m.formatDeSequence() != null)) {
                valeurs.put(r.getKey(), defaut(e, m, brouillon));
            }
        }
        if (valeurs.entrySet().stream().allMatch(v -> memeValeur(e.membre(v.getKey()), avant.get(v.getKey()), v.getValue()))) {
            item.outcome = "unchanged";
            return;
        }
        if (!d.misesAJour()) {
            item.errors.add(j.erreurSur(premier, "existe"));
            return;
        }
        DerniereEcriture derniere = j.dernieres.get(item.record);
        if (derniere == null || !d.id().equals(derniere.reprise())) {
            item.errors.add(j.erreurSur(premier, "existe"));
            return;
        }
        if (!Objects.equals(derniere.version(), version(avant))) {
            item.errors.add(j.erreurSur(premier, "modifie-depuis"));
            return;
        }
        for (String sf : j.champsEtat) {
            if (valeurs.containsKey(sf) && !Moteur.memeJson(valeurs.get(sf), avant.get(sf))) {
                item.errors.add(j.erreurSur(sf, "etat-modifie"));
                return;
            }
        }
        boolean clos = !moteur.modifiable(e.ref(), avant);
        if (clos && !Boolean.TRUE.equals(d.r().get("correctClosed"))) {
            item.errors.add(j.erreurSur(premier, "etat-clos"));
            return;
        }
        Map<String, Object> apres = new LinkedHashMap<>(avant);
        for (Map.Entry<String, Object> v : valeurs.entrySet()) {
            Membre m = e.membre(v.getKey());
            // Un numéro attribué ne se remplace jamais (décision 4 du premier document).
            if (m.formatDeSequence() != null && !Moteur.vide(avant.get(v.getKey())) && !Moteur.memeJson(avant.get(v.getKey()), v.getValue())) {
                item.errors.add(j.erreurSur(v.getKey(), "attribute-not-writable"));
                return;
            }
            apres.put(v.getKey(), v.getValue());
        }
        moteur.garderOrganisation(j.session, e, "update", avant, apres, moteur.rolesSur(j.session, e.ref()).stream().filter(r -> r.droits().modifier()).toList());
        apres.put(Magasin.VERSION, version(avant) + 1);
        moteur.ecriture().auditer(apres, j.session, false);
        moteur.magasin.remplacer(e, apres);
        rapporter(j, item, moteur.validation().valider(e, avant, apres, j.session, Set.of(), j.session, j.exemptions));
        if (!item.errors.isEmpty()) {
            return;
        }
        moteur.journal().modification(e, avant, apres, j.session, Journal.Acte.reprise(j.d.id(), j.d.libelle(), j.lotId,
                moteur.acces(j.session, e, avant).roles().stream().filter(r -> r.droits().modifier()).map(Acces.RoleSur::role).toList()));
        porterCompteurs(e, apres);
        item.outcome = "updated";
        item.correctionClose = clos;
        item.versionEcrite = version(apres);
        j.cles.ajouter(e.ref(), apres);
    }

    private void creer(Jugement j, Item item, Map<String, Object> valeurs) {
        Entite e = j.e;
        // États admis (etat-non-admis) : un état reçu doit être cité par states.
        for (String sf : j.champsEtat) {
            Object v = valeurs.get(sf);
            if (v != null && !textes(j.etatsAdmis.get(sf)).contains(v)) {
                item.errors.add(j.erreurSur(sf, "etat-non-admis"));
                return;
            }
        }
        Map<String, Object> enr = new LinkedHashMap<>();
        enr.put(Magasin.ID, Identifiants.nouveau());
        enr.put(Magasin.VERSION, 1);
        enr.put(Magasin.SUPPRIME, false);
        Map<String, Object> brouillon = new LinkedHashMap<>(valeurs);
        for (Membre m : e.membres().values()) {
            if (m.estCalcule() || (m.estRelation() && !modele().porteLaRelation(e, m))) {
                continue;
            }
            // Une cellule vide prend la valeur par défaut, évaluée avec la session du système (décision 5) : jamais le
            // rattachement de l'opérateur pour la structure d'une entité cloisonnée.
            Object recu = valeurs.get(m.nom());
            Object v = Moteur.vide(recu) ? defaut(e, m, brouillon) : recu;
            enr.put(m.nom(), v);
            brouillon.put(m.nom(), v);
        }
        // Référence séquentielle (section 8) : une valeur reprise est gardée ; vide, elle est attribuée si l'attribut est
        // numéroté à la création, sinon elle reste vide (avertissement reference-absente).
        List<String> aLaCreation = moteur.numerotesALaCreation(e.ref());
        for (Membre m : e.membres().values()) {
            if (!m.estAttribut() || m.formatDeSequence() == null || !Moteur.vide(enr.get(m.nom()))) {
                continue;
            }
            if (aLaCreation.contains(m.nom())) {
                enr.put(m.nom(), moteur.prochainNumero(e, m));
            } else {
                item.warnings.add(remarque(null, m.nom(), "reference-absente", MESSAGES_DE_LIGNE.get("reference-absente")));
            }
        }
        moteur.garderOrganisation(j.session, e, "create", null, enr, moteur.rolesSur(j.session, e.ref()).stream().filter(r -> r.droits().creer()).toList());
        moteur.ecriture().auditer(enr, j.session, true);
        moteur.magasin.inserer(e, enr);
        rapporter(j, item, moteur.validation().valider(e, null, enr, j.session, Set.of(), j.session, j.exemptions));
        if (!item.errors.isEmpty()) {
            return;
        }
        // Cloisonnement : une structure vide est refusée, sauf unscoped: allow (avertissement et réserve au bon).
        if (j.chemin != null && moteur.cloisonnement().structureDe(e, enr) == null) {
            if ("allow".equals(j.d.r().get("unscoped"))) {
                item.warnings.add(erreurDeLigne("hors-de-toute-portee", null));
            } else {
                item.errors.add(erreurDeLigne("hors-de-toute-portee", null));
                return;
            }
        }
        List<String> roles = Ecriture.rolesDeCreation(moteur.acces(j.session, e, enr));
        if (roles.isEmpty()) {
            item.errors.add(erreurDeLigne("forbidden", null));
            return;
        }
        porterCompteurs(e, enr);
        String id = (String) enr.get(Magasin.ID);
        // Historique : la création de source import, avec l'état écrit, avant le circuit qu'elle ouvre.
        moteur.processus().consignerReprise(e.ref(), id, j.session, j.d.id(), j.d.libelle(), j.lotId, roles);
        moteur.journal().creation(e, enr, j.session, Journal.Acte.reprise(j.d.id(), j.d.libelle(), j.lotId, roles));
        if (j.d.r().get("openCircuits") instanceof Map<?, ?> circuits) {
            String auteur = moteur.loginDe(enr.get((String) circuits.get("author")));
            String refus = moteur.processus().previsionDesCircuits(e.ref(), enr, j.session, auteur);
            if (refus != null) {
                item.errors.add(erreurDeLigne(refus, null));
                return;
            }
            moteur.processus().ouvrirCircuitsALaReprise(e.ref(), id, j.session, auteur);
        }
        item.outcome = "created";
        item.record = id;
        Map<String, Object> relu = moteur.magasin.lire(e, id);
        item.versionEcrite = relu == null ? 1 : version(relu);
        j.cles.ajouter(e.ref(), enr);
        j.identites.put(cleDIndex(identite(enr, j.d.match())), id);
    }

    /** Compteurs portés au rang des numéros repris qui suivent le format (valeur = max(valeur, n)). */
    private void porterCompteurs(Entite e, Map<String, Object> enr) {
        for (Membre m : e.membres().values()) {
            if (!m.estAttribut() || m.formatDeSequence() == null) {
                continue;
            }
            Numerotation.Lu numero = Numerotation.relire(m.formatDeSequence(), enr.get(m.nom()));
            if (numero != null) {
                moteur.magasin.porterCompteur(Numerotation.attribut(e.ref(), m.nom()), numero.periode(), numero.n());
            }
        }
    }

    // ---------------------------------------------------------------- lots

    /** Exemptions d'une reprise, avec leurs libellés : {@code notInPast} des membres nommés, règles nommées. */
    private List<Object> exemptionsDe(Definition d) {
        Entite e = modele().entite(d.entite());
        Map<String, Object> exempt = objet(d.r().get("exempt"));
        List<Object> sortie = new ArrayList<>();
        for (String membre : textes(exempt.get("notInPast"))) {
            Membre m = e.membre(membre);
            Map<String, Object> x = new LinkedHashMap<>();
            x.put("kind", "notInPast");
            x.put("member", membre);
            x.put("label", "« " + (m != null ? m.libelle() : membre) + " » peut être dans le passé");
            sortie.add(x);
        }
        for (String regle : textes(exempt.get("rules"))) {
            Regle r = modele().regles().get(regle);
            Map<String, Object> x = new LinkedHashMap<>();
            x.put("kind", "rule");
            x.put("rule", regle);
            x.put("label", r != null && r.libelle() != null ? r.libelle() : regle);
            sortie.add(x);
        }
        return sortie;
    }

    /**
     * Colonnes que le fichier doit porter ({@code GET /api/imports}) : texte d'en-tête, membre rempli, son libellé et son
     * type, et la conversion déclarée. {@code required} dit si la cellule peut rester vide.
     */
    private List<Object> colonnesAttendues(Definition d) {
        Entite e = modele().entite(d.entite());
        List<Object> sortie = new ArrayList<>();
        objet(d.r().get("columns")).forEach((header, c) -> {
            Map<String, Object> decl = objet(c);
            String member = (String) decl.get("member");
            Membre m = e.membre(member);
            Map<String, Object> x = new LinkedHashMap<>();
            x.put("header", header);
            x.put("member", member);
            x.put("label", m != null ? m.libelle() : member);
            x.put("type", m == null ? null : m.estRelation() ? "relation" : m.type().code());
            x.put("required", m != null && m.obligatoire() && !m.definition().containsKey("default") && m.formatDeSequence() == null);
            decl.forEach((cle, valeur) -> {
                if (!"member".equals(cle)) {
                    x.put(cle, valeur);
                }
            });
            sortie.add(x);
        });
        return sortie;
    }

    private String empreinteDeLaDeclaration(String id) {
        return sha256(Json.ecrire(modele().imports().get(id)).getBytes(StandardCharsets.UTF_8));
    }

    // ---------------------------------------------------------------- routes

    /** {@code GET /api/imports} : fenêtre, et reprises que la session peut lancer, avec leur ordre indicatif et le dernier lot appliqué. */
    public Map<String, Object> lister(Session session) {
        List<Map<String, Object>> items = new ArrayList<>();
        for (String id : permises(session)) {
            Definition d = new Definition(id, modele().imports().get(id));
            Entite e = modele().entite(d.entite());
            Map<String, Object> x = new LinkedHashMap<>();
            x.put("id", id);
            x.put("label", d.libelle());
            if (d.r().get("description") != null) {
                x.put("description", d.r().get("description"));
            }
            x.put("entity", d.entite());
            x.put("source", d.r().get("source"));
            x.put("columns", colonnesAttendues(d));
            x.put("exemptions", exemptionsDe(d));
            // after : reprises du même module dont elle cite l'entité par une relation reprise (décision 12).
            Set<String> cibles = new LinkedHashSet<>();
            for (String nom : d.membres().keySet()) {
                Membre m = e.membre(nom);
                if (m != null && m.estRelation()) {
                    cibles.add(m.cible());
                }
            }
            List<String> after = new ArrayList<>();
            modele().imports().forEach((autre, r) -> {
                if (!autre.equals(id) && Objects.equals(r.get("module"), d.r().get("module")) && cibles.contains(r.get("entity"))) {
                    after.add(autre);
                }
            });
            x.put("after", after);
            List<Lot> derniers = jdbc().query("SELECT " + COLONNES_DU_LOT + " FROM " + LOTS + " WHERE \"reprise\" = ? AND \"statut\" = 'applied'"
                    + " ORDER BY \"rang\" DESC LIMIT 1", (r, n) -> lot(r), id);
            if (derniers.isEmpty()) {
                x.put("lastApplied", null);
            } else {
                Map<String, Object> dernier = new LinkedHashMap<>();
                dernier.put("at", derniers.get(0).appliqueLe);
                dernier.put("run", derniers.get(0).id);
                dernier.put("counts", derniers.get(0).comptes);
                x.put("lastApplied", dernier);
            }
            items.add(x);
        }
        Map<String, Object> sortie = new LinkedHashMap<>();
        sortie.put("window", fenetre());
        sortie.put("items", items);
        return sortie;
    }

    /** {@code POST …/check} : contrôle à blanc → 201 et le lot {@code checked} (même avec des refus). */
    public Map<String, Object> controler(Session session, String module, String nom, byte[] fichier) {
        Definition d = definition(module, nom);
        exigerRubrique(session, d);
        exigerDroits(session, d);
        exigerFenetre();
        byte[] octets = fichierRecu(fichier);
        return moteur.transaction(() -> {
            verrouiller(d.id());
            LectureDuLot.Lot lu = lire(d, octets);
            String lotId = Identifiants.nouveau();
            Rendu rendu = moteur.magasin.essayer(() -> juger(new Jugement(session, d, lotId), lu));
            Lot lot = new Lot();
            lot.id = lotId;
            lot.reprise = d.id();
            lot.libelle = d.libelle();
            lot.entite = d.entite();
            lot.statut = "checked";
            lot.par = session.login();
            lot.parLibelle = moteur.nomDe(session.login());
            lot.controleLe = moteur.instant();
            lot.fenetreJusqua = (String) fenetre().get("until");
            lot.sha256 = sha256(octets);
            lot.taille = octets.length;
            lot.lignes = rendu.items().size();
            lot.modeleSha256 = modele().empreinte();
            lot.declarationSha256 = empreinteDeLaDeclaration(d.id());
            lot.plan = rendu.plan();
            lot.planSha256 = sha256(Json.ecrire(rendu.plan()).getBytes(StandardCharsets.UTF_8));
            lot.comptes = rendu.comptes();
            lot.colonnesIgnorees = rendu.ignorees();
            lot.exemptions = exemptionsDe(d);
            journaliser(lot, rendu.items(), false);
            return servirLot(lot, Map.of());
        });
    }

    /**
     * {@code POST …/runs/{id}/apply} : application tout ou rien du lot contrôlé, sur le même fichier et le plan confirmé
     * (section 0.2). Rend le lot {@code applied} ; ou {@code 422 import-rejected} (une ligne refusée au rejeu) ; ou
     * {@code 409 import-plan-changed} (le plan rejugé diffère) : rien n'est écrit, et le lot est journalisé {@code rejected}.
     */
    @SuppressWarnings("unchecked")
    public Map<String, Object> appliquer(Session session, String module, String nom, String idLot, byte[] fichier, String planConfirme) {
        Definition d = definition(module, nom);
        exigerRubrique(session, d);
        exigerDroits(session, d);
        exigerFenetre();
        byte[] octets = fichierRecu(fichier);
        if (planConfirme == null || planConfirme.isEmpty()) {
            throw Probleme.mauvaiseRequete("le champ plan porte l'empreinte du plan confirmé");
        }
        Object[] issue = moteur.transaction(() -> {
            verrouiller(d.id());
            Lot lot = lireLot(idLot);
            if (lot == null || !lot.reprise.equals(d.id())) {
                throw Probleme.introuvable("lot inconnu");
            }
            if (!Objects.equals(lot.par, session.login())) {
                throw new Probleme(403, "import-not-yours", "ce lot a été contrôlé par une autre personne : contrôlez le fichier vous-même avant de l'appliquer");
            }
            if ("applied".equals(lot.statut)) {
                throw new Probleme(409, "import-applied", "ce lot est déjà appliqué");
            }
            if (!lot.sha256.equals(sha256(octets))) {
                throw new Probleme(409, "import-file-changed", "le fichier n'est pas celui du contrôle : contrôlez-le à nouveau");
            }
            if (!"checked".equals(lot.statut) || !lot.modeleSha256.equals(modele().empreinte()) || !lot.declarationSha256.equals(empreinteDeLaDeclaration(d.id()))) {
                throw new Probleme(409, "import-stale",
                        "le modèle ou la reprise ont changé depuis le contrôle, ou ce lot a été refusé : contrôlez le fichier à nouveau");
            }
            if (lot.refusees() > 0) {
                throw new Probleme(409, "import-has-rejections", "ce lot a des lignes refusées : corrigez le fichier et contrôlez-le à nouveau");
            }
            if (!planConfirme.equals(lot.planSha256)) {
                throw new Probleme(409, "import-plan-changed", "le plan confirmé n'est pas celui du contrôle");
            }
            LectureDuLot.Lot lu = lire(d, octets);
            Rendu rendu;
            try {
                rendu = moteur.magasin.pointDeReprise(() -> {
                    Rendu juge = juger(new Jugement(session, d, lot.id), lu);
                    if (juge.refusees() > 0) {
                        throw new Refus(juge, List.of());
                    }
                    List<Map<String, Object>> ecarts = new ArrayList<>();
                    for (int i = 0; i < juge.plan().size(); i++) {
                        Map<String, Object> p = (Map<String, Object>) juge.plan().get(i);
                        Object prevu = i < lot.plan.size() ? lot.plan.get(i) : null;
                        if (!memeLigneDePlan(p, objet(prevu))) {
                            Map<String, Object> ecart = new LinkedHashMap<>();
                            ecart.put("line", p.get("line"));
                            Object planned = null;
                            for (Object x : lot.plan) {
                                if (Objects.equals(String.valueOf(objet(x).get("line")), String.valueOf(p.get("line")))) {
                                    planned = objet(x).get("outcome");
                                }
                            }
                            ecart.put("planned", planned);
                            ecart.put("outcome", p.get("outcome"));
                            ecarts.add(ecart);
                        }
                    }
                    if (juge.plan().size() != lot.plan.size() || !ecarts.isEmpty()) {
                        throw new Refus(juge, ecarts);
                    }
                    return juge;
                });
            } catch (Refus refus) {
                lot.statut = "rejected";
                lot.rejeteLe = moteur.instant();
                lot.comptes = refus.rendu.comptes();
                lot.plan = refus.rendu.plan();
                journaliser(lot, refus.rendu.items(), false);
                if (refus.rendu.refusees() > 0) {
                    List<Map<String, Object>> refusees = new ArrayList<>();
                    for (Item it : refus.rendu.items()) {
                        if ("rejected".equals(it.issue())) {
                            Map<String, Object> l = new LinkedHashMap<>();
                            l.put("line", it.line);
                            l.put("outcome", "rejected");
                            if (it.existant && it.record != null) {
                                l.put("record", it.record);
                            }
                            l.put("errors", it.errors);
                            if (!it.warnings.isEmpty()) {
                                l.put("warnings", it.warnings);
                            }
                            refusees.add(l);
                        }
                    }
                    int n = refus.rendu.refusees();
                    return new Object[] {new Probleme(422, "import-rejected", n + " ligne" + (n > 1 ? "s" : "") + " refusée" + (n > 1 ? "s" : "")
                            + " : rien n'est écrit", refusees)};
                }
                return new Object[] {new Probleme(409, "import-plan-changed", "les données ont changé depuis le contrôle : rien n'est écrit, contrôlez le fichier à nouveau",
                        refus.ecarts)};
            }
            lot.statut = "applied";
            lot.appliqueLe = moteur.instant();
            lot.comptes = rendu.comptes();
            lot.plan = rendu.plan();
            journaliser(lot, rendu.items(), true);
            return new Object[] {servirLot(lot, Map.of())};
        });
        if (issue[0] instanceof Probleme refus) {
            throw refus;
        }
        return (Map<String, Object>) issue[0];
    }

    private Lot lotDe(Session session, String module, String nom, String idLot) {
        Definition d = definition(module, nom);
        exigerRubrique(session, d);
        Lot lot = lireLot(idLot);
        if (lot == null || !lot.reprise.equals(d.id())) {
            throw Probleme.introuvable("lot inconnu");
        }
        return lot;
    }

    /** {@code GET …/runs} : journal des lots de la reprise, le plus récent d'abord, paginé (lisible fenêtre fermée). */
    public Map<String, Object> lots(Session session, String module, String nom, Map<String, String> requete) {
        Definition d = definition(module, nom);
        exigerRubrique(session, d);
        int size = Math.min(Math.max(Lecture.nombre(requete.get("size"), TAILLE_DES_LOTS_PAR_DEFAUT), 1), TAILLE_DES_LOTS_MAXIMALE);
        int page = Math.max(Lecture.nombre(requete.get("page"), 1), 1);
        Long total = jdbc().queryForObject("SELECT count(*) FROM " + LOTS + " WHERE \"reprise\" = ?", Long.class, d.id());
        List<Lot> lus = jdbc().query("SELECT " + COLONNES_DU_LOT + " FROM " + LOTS + " WHERE \"reprise\" = ? ORDER BY \"rang\" DESC LIMIT ? OFFSET ?",
                (x, n) -> lot(x), d.id(), size, (long) (page - 1) * size);
        Map<String, Object> sortie = new LinkedHashMap<>();
        sortie.put("items", lus.stream().map(this::entete).toList());
        sortie.put("page", page);
        sortie.put("size", size);
        sortie.put("total", total == null ? 0 : total);
        return sortie;
    }

    /** {@code GET …/runs/{id}} : le lot et une page de son compte rendu. */
    public Map<String, Object> lot(Session session, String module, String nom, String idLot, Map<String, String> requete) {
        return servirLot(lotDe(session, module, nom, idLot), requete);
    }

    /** Compte rendu d'un lot en CSV : octets et nom du fichier. */
    public record CompteRendu(byte[] octets, String nom) {
    }

    /**
     * {@code GET …/runs/{id}/report} : compte rendu en CSV (UTF-8 avec marque d'ordre des octets, séparateur « ; ») : une
     * ligne par erreur ou avertissement, une ligne pour une ligne sans remarque. Aucune valeur de cellule.
     */
    public CompteRendu compteRendu(Session session, String module, String nom, String idLot) {
        Lot lot = lotDe(session, module, nom, idLot);
        StringBuilder texte = new StringBuilder("\uFEFF");
        texte.append(String.join(";", List.of("ligne", "issue", "nature", "colonne", "chemin", "code", "message"))).append("\r\n");
        jdbc().query("SELECT \"ligne\", \"issue\", \"enregistrement\", \"correction_close\", \"erreurs\", \"avertissements\" FROM " + LIGNES
                + " WHERE \"lot\" = ? ORDER BY \"rang\"", (org.springframework.jdbc.core.RowCallbackHandler) x -> {
                    String ligne = String.valueOf(x.getInt("ligne"));
                    String issue = x.getString("issue");
                    List<Object[]> remarques = new ArrayList<>();
                    liste(Json.lire(x.getString("erreurs"))).forEach(r -> remarques.add(new Object[] {"erreur", objet(r)}));
                    liste(Json.lire(x.getString("avertissements"))).forEach(r -> remarques.add(new Object[] {"avertissement", objet(r)}));
                    if (remarques.isEmpty()) {
                        texte.append(String.join(";", ligne, issue, "", "", "", "", "")).append("\r\n");
                    }
                    for (Object[] r : remarques) {
                        @SuppressWarnings("unchecked")
                        Map<String, Object> m = (Map<String, Object>) r[1];
                        texte.append(String.join(";", List.of(ligne, champ(issue), champ(r[0]), champ(m.get("column")), champ(m.get("path")), champ(m.get("code")),
                                champ(m.get("message"))))).append("\r\n");
                    }
                }, Identifiants.uuid(lot.id));
        return new CompteRendu(texte.toString().getBytes(StandardCharsets.UTF_8), "reprise-" + lot.id + ".csv");
    }

    private static String champ(Object v) {
        String t = v == null ? "" : String.valueOf(v);
        return t.matches("(?s).*[;\"\r\n].*") ? "\"" + t.replace("\"", "\"\"") + "\"" : t;
    }

    /** Deux lignes de plan sont-elles égales ? (le plan relu de la base n'a plus l'ordre de ses clés) */
    private static boolean memeLigneDePlan(Map<String, Object> a, Map<String, Object> b) {
        for (String cle : List.of("line", "outcome", "entity", "record", "version")) {
            if (!Objects.equals(a.get(cle) == null ? null : String.valueOf(a.get(cle)), b.get(cle) == null ? null : String.valueOf(b.get(cle)))) {
                return false;
            }
        }
        return a.size() == b.size();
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
