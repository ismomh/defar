package defar.socle.donnees;

import static defar.socle.donnees.Nommage.citer;

import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Supplier;
import java.util.stream.Collectors;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import defar.socle.expressions.Temps;
import defar.socle.json.Json;
import defar.socle.json.Nombres;
import defar.socle.modele.Entite;
import defar.socle.modele.Membre;
import defar.socle.modele.Modele;
import defar.socle.modele.SorteRelation;

/**
 * Magasin des enregistrements dans PostgreSQL : le pendant de {@code src/execution/magasin.js}, avec la
 * même forme d'enregistrement que le moteur de référence.
 *
 * <p>Un enregistrement est une table de valeurs JSON : {@code id}, {@code _version}, {@code _deleted},
 * {@code _audit} ({@code createdBy}, {@code createdAt}, {@code updatedBy}, {@code updatedAt}) si l'entité a
 * l'audit, puis ses membres enregistrés — attribut : sa valeur (date, instant et heure en textes, nombre
 * en décimal exact, fichier en objet {@code id, name, size, contentType}) ; relation vers un
 * enregistrement portée par l'entité : son identifiant ; relation à plusieurs-plusieurs portée par
 * l'entité : la liste des identifiants. Les enregistrements rendus ne se modifient pas : on en écrit une
 * copie.
 *
 * <p>Toute écriture se fait dans une {@link #transaction}. Pendant une transaction, les enregistrements
 * lus par leur identifiant sont gardés en mémoire.
 *
 * <p><b>Valeurs que la base refuse.</b> Le moteur écrit d'abord et valide ensuite (les règles de
 * validation lisent le magasin), alors que la base refuse sur-le-champ un doublon d'attribut unique, un
 * code d'énumération inconnu ou une valeur d'un autre type que sa colonne. Une telle valeur est écrite
 * vide et la transaction est « vouée à l'annulation » : la validation, qui juge l'enregistrement tel qu'il
 * a été reçu, la refusera ; si elle ne le fait pas, la transaction échoue au lieu de valider une écriture
 * incomplète.
 */
public final class Magasin {

    public static final String ID = "id";
    public static final String VERSION = "_version";
    public static final String SUPPRIME = "_deleted";
    public static final String AUDIT = "_audit";

    private static final Object INENREGISTRABLE = new Object();
    /** Essais au plus d'un acte que d'autres transactions contrarient. */
    private static final int ESSAIS_MAX = 5;

    /** Taille maximale d'un fichier déposé quand rien n'est configuré : celle d'un corps de requête du serveur de référence. */
    public static final long TAILLE_MAXIMALE_PAR_DEFAUT = 12L * 1024 * 1024;

    private final JdbcTemplate jdbc;
    private final Modele modele;
    private final ZoneId fuseau;
    private final TransactionTemplate requise;
    /** Lecture seule sur une image des données. */
    private final TransactionTemplate image;
    private final TransactionTemplate imbriquee;
    private final StockageFichiers fichiers;
    private final Map<String, Table> tables = new ConcurrentHashMap<>();
    private final ThreadLocal<Unite> unite = new ThreadLocal<>();

    /**
     * État d'une transaction : enregistrements déjà lus, résultats mémorisés, valeurs lues une fois pour toute
     * la transaction ({@link #constante}), et raison d'une annulation forcée.
     */
    private static final class Unite {
        private final Map<String, Map<String, Object>> parIdentifiant = new HashMap<>();
        private final Map<Object, Object> memoire = new HashMap<>();
        private final Map<Object, Object> constantes = new HashMap<>();
        private String vouee;
        /** Profondeur des {@link Magasin#essayer} en cours : ce qui s'y écrit sera annulé. */
        private int essais;

        void oublier() {
            parIdentifiant.clear();
            memoire.clear();
        }
    }

    /** Table d'une entité : ses membres qui ont une colonne, et ses relations qui ont une table de liaison. */
    private record Table(Entite entite, String nom, List<Membre> colonnes, List<Membre> liaisons) {
    }

    /**
     * Ligne d'une {@link Requete}.
     *
     * @param enr      l'enregistrement
     * @param drapeaux valeur de chaque drapeau de la requête, dans l'ordre
     */
    public record Ligne(Map<String, Object> enr, List<Boolean> drapeaux) {
    }

    /**
     * Fichier déposé, ou produit par un document.
     *
     * @param id            identifiant
     * @param nom           nom du fichier
     * @param typeDeContenu type de contenu
     * @param taille        taille en octets
     * @param contenu       octets, ou {@code null} quand on ne les a pas lus
     * @param deposePar     identifiant de connexion de qui l'a déposé ; {@code null} pour le système
     * @param specimen      spécimen de signature : servi à personne, lu seulement par le rendu d'un document
     * @param production    marque d'un document figé, ou {@code null}
     */
    public record Fichier(String id, String nom, String typeDeContenu, long taille, byte[] contenu, String deposePar, boolean specimen,
            Production production) {

        public Fichier(String id, String nom, String typeDeContenu, long taille, byte[] contenu, String deposePar) {
            this(id, nom, typeDeContenu, taille, contenu, deposePar, false, null);
        }
    }

    /**
     * Marque d'un document figé (action {@code produce}, docs/execution.md, « Documents »).
     *
     * @param document      référence qualifiée du document
     * @param enregistrement identifiant de l'enregistrement
     * @param sha256        empreinte des octets du PDF
     * @param code          code de vérification (« XXXX-XXXX-XXXX »)
     */
    public record Production(String document, String enregistrement, String sha256, String code) {
    }

    /** Magasin dont les fichiers déposés sont rangés en base, jusqu'à 12 Mo. */
    public Magasin(JdbcTemplate jdbc, PlatformTransactionManager transactions, Modele modele) {
        this(jdbc, transactions, modele, StockageFichiers.enBase(TAILLE_MAXIMALE_PAR_DEFAUT));
    }

    public Magasin(JdbcTemplate jdbc, PlatformTransactionManager transactions, Modele modele, StockageFichiers fichiers) {
        this.fichiers = fichiers;
        this.jdbc = jdbc;
        this.modele = modele;
        this.fuseau = modele.app().fuseau();
        this.requise = new TransactionTemplate(transactions);
        this.image = new TransactionTemplate(transactions);
        this.image.setReadOnly(true);
        this.image.setIsolationLevel(TransactionDefinition.ISOLATION_REPEATABLE_READ);
        this.imbriquee = new TransactionTemplate(transactions);
        this.imbriquee.setPropagationBehavior(TransactionDefinition.PROPAGATION_NESTED);
    }

    public Modele modele() {
        return modele;
    }

    /**
     * Accès SQL des tables du système ({@code defar_*}), que tiennent le workflow et les événements : il
     * partage la connexion de la transaction en cours.
     */
    public JdbcTemplate jdbc() {
        return jdbc;
    }

    // ---------------------------------------------------------------- transactions

    /** Exécute une action dans une transaction : tout ou rien. Une transaction déjà ouverte est poursuivie. */
    public <T> T transaction(Supplier<T> action) {
        return transaction(requise, action);
    }

    /**
     * Exécute une lecture sur une seule image des données ({@code REPEATABLE READ}, lecture seule) : deux requêtes y
     * voient les mêmes enregistrements, et une écriture y échoue. Une transaction déjà ouverte est poursuivie.
     */
    public <T> T lectureSurUneImage(Supplier<T> action) {
        return transaction(image, action);
    }

    private <T> T transaction(TransactionTemplate gabarit, Supplier<T> action) {
        if (unite.get() != null) {
            return action.get();
        }
        Unite ouverte = new Unite();
        unite.set(ouverte);
        try {
            return gabarit.execute(statut -> {
                T resultat = action.get();
                if (ouverte.vouee != null) {
                    throw new IllegalStateException("écriture incomplète que la validation aurait dû refuser : " + ouverte.vouee);
                }
                return resultat;
            });
        } finally {
            unite.remove();
        }
    }

    /**
     * Exécute une action dans la transaction en cours, puis annule tout ce qu'elle a écrit (point de
     * reprise) : c'est ainsi qu'on valide un enregistrement sans l'enregistrer.
     */
    public <T> T essayer(Supplier<T> action) {
        Unite ouverte = uniteExigee();
        String vouee = ouverte.vouee;
        ouverte.essais++;
        try {
            return imbriquee.execute(statut -> {
                statut.setRollbackOnly();
                return action.get();
            });
        } finally {
            ouverte.essais--;
            ouverte.oublier();
            ouverte.vouee = vouee;
        }
    }

    /**
     * Exécute une action dans la transaction en cours, derrière un point de reprise : si elle échoue, ce
     * qu'elle a écrit est annulé (le reste de la transaction est gardé) et l'exception remonte. C'est
     * ainsi qu'une réaction à un événement échoue seule.
     */
    public <T> T pointDeReprise(Supplier<T> action) {
        Unite ouverte = uniteExigee();
        String vouee = ouverte.vouee;
        try {
            return imbriquee.execute(statut -> action.get());
        } catch (RuntimeException e) {
            ouverte.oublier();
            ouverte.vouee = vouee;
            throw e;
        }
    }

    /**
     * Attend son tour pour juger un enregistrement d'après d'autres enregistrements : un seul contrôle de cette sorte
     * à la fois pour l'application, toutes instances confondues, jusqu'à la fin de la transaction (verrou consultatif).
     * Sans lui, deux écritures simultanées ne se voient pas l'une l'autre et passent toutes les deux un contrôle qu'elles
     * violent ensemble. Un seul verrou pour tous ces contrôles : ils lisent souvent les mêmes données depuis des entités
     * différentes, et deux verrous pris dans un ordre différent s'interbloqueraient. Ce qui a été lu avant l'attente est oublié.
     */
    public void attendreSonTourDeControle() {
        Unite ouverte = uniteExigee();
        String cle = "(hashtext('defar-controles'), hashtext(current_schema()))";
        if (!Boolean.TRUE.equals(jdbc.queryForObject("SELECT pg_try_advisory_xact_lock" + cle, Boolean.class))) {
            jdbc.query("SELECT pg_advisory_xact_lock" + cle, ligne -> null);
        }
        ouverte.oublier(); // même sans attente : une autre transaction a pu finir depuis ce qui a été lu
    }

    /**
     * Verrouille un enregistrement jusqu'à la fin de la transaction : une saisie simultanée attend. Rend sa version du
     * moment, -1 s'il n'existe plus ; ce qui a été lu avant est oublié s'il a changé depuis.
     */
    public int verrouiller(Entite entite, String id) {
        Unite ouverte = uniteExigee();
        UUID uuid = Identifiants.uuid(id);
        Integer version = uuid == null ? null : jdbc.query("SELECT " + citer(Nommage.VERSION) + " FROM " + citer(Nommage.table(entite)) + " WHERE "
                + citer(Nommage.ID) + " = ? FOR NO KEY UPDATE", lignes -> lignes.next() ? lignes.getInt(1) : null, uuid);
        Map<String, Object> lu = ouverte.parIdentifiant.get(entite.ref() + "/" + id);
        if (version == null || lu == null || ((Number) lu.get(VERSION)).intValue() != version) {
            ouverte.oublier();
        }
        return version == null ? -1 : version;
    }

    /**
     * Conflit entre deux transactions : l'enregistrement a changé entre sa lecture et son écriture. Il porte l'état SQL
     * d'un échec de sérialisation : l'acte entier se rejoue sur les données à jour ({@link #transactionRejouee}).
     */
    public static RuntimeException conflit(String message) {
        return new org.springframework.dao.OptimisticLockingFailureException(message, new java.sql.SQLException(message, "40001"));
    }

    /** L'erreur (ou l'une de ses causes) est-elle un conflit entre deux transactions (sérialisation, interblocage) ? */
    public static boolean estUnConflit(Throwable erreur) {
        for (Throwable t = erreur; t != null; t = t.getCause() == t ? null : t.getCause()) {
            if (t instanceof java.sql.SQLException sql && ("40001".equals(sql.getSQLState()) || "40P01".equals(sql.getSQLState()))) {
                return true;
            }
        }
        return false;
    }

    /**
     * Exécute une action dans une transaction et la rejoue entière, au plus {@link #ESSAIS_MAX} fois, quand une autre
     * transaction a changé entre-temps ce qu'elle écrit. Dans une transaction déjà ouverte, le conflit remonte : c'est
     * elle qui se rejoue.
     */
    public <T> T transactionRejouee(Supplier<T> action) {
        if (unite.get() != null) {
            return action.get();
        }
        for (int essai = 1;; essai++) {
            try {
                return transaction(action);
            } catch (RuntimeException e) {
                if (essai == ESSAIS_MAX || !estUnConflit(e)) {
                    throw e;
                }
            }
        }
    }

    /** Résultat d'un calcul, gardé jusqu'à la prochaine écriture de la transaction (ou recalculé hors transaction). */
    @SuppressWarnings("unchecked")
    public <T> T memoriser(Object cle, Supplier<T> calcul) {
        Unite ouverte = unite.get();
        if (ouverte == null) {
            return calcul.get();
        }
        if (!ouverte.memoire.containsKey(cle)) {
            ouverte.memoire.put(cle, calcul.get());
        }
        return (T) ouverte.memoire.get(cle);
    }

    /**
     * Valeur lue une seule fois par transaction : gardée jusqu'à la fin de la transaction, malgré ses
     * écritures (au contraire de {@link #memoriser}), sauf {@link #oublierConstante} ou {@link #vider} ;
     * recalculée à chaque appel hors transaction. C'est ainsi que les paramètres applicatifs sont lus
     * (docs/conception-parametres.md, section 7 : une lecture par transaction, sans cache entre transactions).
     */
    @SuppressWarnings("unchecked")
    public <T> T constante(Object cle, Supplier<T> calcul) {
        Unite ouverte = unite.get();
        if (ouverte == null) {
            return calcul.get();
        }
        if (!ouverte.constantes.containsKey(cle)) {
            ouverte.constantes.put(cle, calcul.get());
        }
        return (T) ouverte.constantes.get(cle);
    }

    /** Oublie une valeur lue par {@link #constante} dans la transaction en cours (après l'avoir écrite). */
    public void oublierConstante(Object cle) {
        Unite ouverte = unite.get();
        if (ouverte != null) {
            ouverte.constantes.remove(cle);
        }
    }

    /** Une transaction du magasin est-elle ouverte sur ce fil ? */
    public boolean enTransaction() {
        return unite.get() != null;
    }

    private Unite uniteExigee() {
        Unite ouverte = unite.get();
        if (ouverte == null) {
            throw new IllegalStateException("une écriture dans le magasin se fait dans une transaction");
        }
        return ouverte;
    }

    // ---------------------------------------------------------------- lecture

    /** Enregistrement d'un identifiant, supprimé logiquement ou non ; {@code null} s'il n'existe pas. */
    public Map<String, Object> lire(Entite entite, Object id) {
        UUID uuid = Identifiants.uuid(id);
        if (uuid == null) {
            return null;
        }
        Unite ouverte = unite.get();
        String cle = entite.ref() + "/" + id;
        if (ouverte != null && ouverte.parIdentifiant.containsKey(cle)) {
            return ouverte.parIdentifiant.get(cle);
        }
        Table table = table(entite);
        String sql = "SELECT " + selection(table, "t0") + " FROM " + citer(table.nom()) + " t0 WHERE t0." + citer(Nommage.ID) + " = ?";
        Map<String, Object> enr = jdbc.query(sql, lignes -> lignes.next() ? enregistrement(table, lignes) : null, uuid);
        if (ouverte != null) {
            ouverte.parIdentifiant.put(cle, enr);
        }
        return enr;
    }

    /**
     * Lit en une requête les enregistrements de ces identifiants que la transaction n'a pas encore lus : {@link #lire} les
     * rend ensuite sans interroger la base. Sans effet hors transaction, où rien n'est gardé.
     */
    public void precharger(Entite entite, Collection<?> ids) {
        Unite ouverte = unite.get();
        if (ouverte == null) {
            return;
        }
        Set<String> aLire = new LinkedHashSet<>();
        for (Object id : ids) {
            if (Identifiants.uuid(id) != null && !ouverte.parIdentifiant.containsKey(entite.ref() + "/" + id)) {
                aLire.add(String.valueOf(id));
            }
        }
        if (aLire.size() < 2) {
            return; // un seul : la lecture à la demande fait la même requête, si elle est utile
        }
        Table table = table(entite);
        String sql = "SELECT " + selection(table, "t0") + " FROM " + citer(table.nom()) + " t0 WHERE t0." + citer(Nommage.ID) + " = ANY (CAST(? AS uuid[]))";
        aLire.forEach(id -> ouverte.parIdentifiant.put(entite.ref() + "/" + id, null));
        jdbc.query(sql, (org.springframework.jdbc.core.RowCallbackHandler) ligne -> {
            Map<String, Object> enr = enregistrement(table, ligne);
            ouverte.parIdentifiant.put(entite.ref() + "/" + enr.get(ID), enr);
        }, Identifiants.tableau(aLire));
    }

    /** Lignes d'une requête, dans son ordre. */
    public List<Ligne> lignes(Requete requete) {
        if (requete.horsDesPages()) {
            return List.of();
        }
        Table table = table(requete.entite());
        List<Object> morceaux = new ArrayList<>();
        morceaux.add("SELECT " + selection(table, requete.jointures().racine().alias()));
        for (Fragment drapeau : requete.drapeaux()) {
            morceaux.add(", (");
            morceaux.add(drapeau);
            morceaux.add(") IS TRUE");
        }
        // La source s'écrit après les drapeaux et le tri : ils ont pu ajouter des jointures.
        if (requete.estUnePage()) {
            morceaux.add(requete.sourceDeLaPage());
        } else {
            Fragment suite = requete.suite();
            morceaux.add(requete.source());
            morceaux.add(suite);
        }
        Fragment sql = Fragment.assembler(morceaux.toArray());
        int premierDrapeau = nombreDeColonnes(table) + 1;
        return jdbc.query(sql.sql(), lignes -> {
            List<Ligne> resultat = new ArrayList<>();
            while (lignes.next()) {
                List<Boolean> drapeaux = new ArrayList<>(requete.drapeaux().size());
                for (int i = 0; i < requete.drapeaux().size(); i++) {
                    drapeaux.add(lignes.getBoolean(premierDrapeau + i));
                }
                resultat.add(new Ligne(enregistrement(table, lignes), drapeaux));
            }
            return resultat;
        }, sql.parametres().toArray());
    }

    /** Tranche d'une requête, et le nombre d'enregistrements de la requête entière. */
    public record Page(long total, List<Ligne> lignes) {
    }

    /**
     * Tranche d'une requête dont la condition coûte cher à évaluer (recherche dans des textes) : la page et le nombre
     * total viennent du même passage sur la table, au lieu d'un passage pour chacun.
     */
    public Page chercher(Requete requete, int nombre, long aPartirDe) {
        requete.tranche(nombre, aPartirDe);
        Fragment sql = requete.tranchePuisTotal();
        List<String> identifiants = new ArrayList<>();
        long[] total = {0};
        jdbc.query(sql.sql(), (org.springframework.jdbc.core.RowCallbackHandler) ligne -> {
            identifiants.add(ligne.getString(1));
            total[0] = ligne.getLong(2);
        }, sql.parametres().toArray());
        if (identifiants.isEmpty()) {
            return new Page(aPartirDe == 0 ? 0 : compter(requete), List.of());
        }
        requete.trouvees(identifiants);
        return new Page(total[0], lignes(requete));
    }

    /** Enregistrements d'une requête, dans son ordre. */
    public List<Map<String, Object>> enregistrements(Requete requete) {
        return lignes(requete).stream().map(Ligne::enr).toList();
    }

    /** Premier enregistrement d'une requête, ou {@code null}. */
    public Map<String, Object> premier(Requete requete) {
        List<Map<String, Object>> trouves = enregistrements(requete.tranche(1, 0));
        return trouves.isEmpty() ? null : trouves.get(0);
    }

    /** Nombre d'enregistrements d'une requête (sans sa tranche). */
    public long compter(Requete requete) {
        Fragment sql = Fragment.assembler("SELECT count(*)", requete.source());
        Long nombre = jdbc.queryForObject(sql.sql(), Long.class, sql.parametres().toArray());
        return nombre == null ? 0 : nombre;
    }

    /**
     * Regroupement des enregistrements d'une requête (docs/contrat-api.md, « Agrégat ») : une rangée par
     * groupe, les expressions dans l'ordre ; les {@code regroupements} premières forment le groupe
     * ({@code GROUP BY} par position, car une expression qui lie un paramètre ne se répète pas à l'identique).
     *
     * @param natures nature de chaque expression : TEXTE (chaîne), NOMBRE (décimal), BOOLEEN, INSTANT (écriture ISO en UTC)
     */
    public List<Object[]> grouper(Requete requete, List<Fragment> expressions, List<TypeSql.Nature> natures, int regroupements) {
        List<Object> morceaux = new ArrayList<>();
        morceaux.add("SELECT ");
        for (int i = 0; i < expressions.size(); i++) {
            morceaux.add(i == 0 ? "" : ", ");
            morceaux.add(expressions.get(i));
        }
        morceaux.add(requete.source());
        if (regroupements > 0) {
            StringBuilder positions = new StringBuilder(" GROUP BY ");
            for (int i = 1; i <= regroupements; i++) {
                positions.append(i == 1 ? "" : ", ").append(i);
            }
            morceaux.add(positions.toString());
        }
        Fragment sql = Fragment.assembler(morceaux.toArray());
        return jdbc.query(sql.sql(), lignes -> {
            List<Object[]> rangees = new ArrayList<>();
            while (lignes.next()) {
                Object[] rangee = new Object[expressions.size()];
                for (int i = 0; i < rangee.length; i++) {
                    rangee[i] = switch (natures.get(i)) {
                        case NOMBRE -> lignes.getBigDecimal(i + 1);
                        case BOOLEEN -> {
                            boolean booleen = lignes.getBoolean(i + 1);
                            yield lignes.wasNull() ? null : booleen;
                        }
                        case INSTANT -> lireInstant(lignes, i + 1);
                        default -> lignes.getString(i + 1);
                    };
                }
                rangees.add(rangee);
            }
            return rangees;
        }, sql.parametres().toArray());
    }

    public boolean existe(Requete requete) {
        return premier(requete) != null;
    }

    /** Nombre de lignes de la table d'une entité, enregistrements supprimés logiquement compris. */
    public long nombreDeLignes(Entite entite) {
        Long nombre = jdbc.queryForObject("SELECT count(*) FROM " + citer(Nommage.table(entite)), Long.class);
        return nombre == null ? 0 : nombre;
    }

    // ---------------------------------------------------------------- conditions usuelles

    /** Condition « ce membre enregistré vaut cette valeur » ; fausse si la valeur ne peut pas être dans la colonne. */
    public Fragment vaut(Requete requete, Membre membre, Object valeur) {
        Object liee = pourColonne(membre, valeur);
        if (liee == null || liee == INENREGISTRABLE || liee instanceof String texte && TexteCalcule.avecNul(texte)) {
            return Fragment.FAUX;
        }
        return Fragment.de(requete.colonne(Nommage.colonne(membre)) + " = CAST(? AS " + TypeSql.de(membre).sql() + ")").avec(liee);
    }

    /** Condition « ce n'est pas cet enregistrement ». */
    public Fragment autreQue(Requete requete, Object id) {
        UUID uuid = Identifiants.uuid(id);
        return uuid == null ? Fragment.VRAI : Fragment.de(requete.colonne(Nommage.ID) + " <> CAST(? AS uuid)").avec(uuid);
    }

    /**
     * Condition sur une requête de l'entité qui porte une relation : « cet enregistrement désigne, par
     * cette relation, l'enregistrement de cet identifiant ».
     */
    public Fragment designe(Requete requete, Membre relation, Object idCible) {
        UUID uuid = Identifiants.uuid(idCible);
        if (uuid == null) {
            return Fragment.FAUX;
        }
        if (relation.relation() != SorteRelation.MANY_TO_MANY) {
            return Fragment.de(requete.colonne(Nommage.colonne(relation)) + " = CAST(? AS uuid)").avec(uuid);
        }
        return Fragment.de(requete.colonne(Nommage.ID) + " IN (SELECT " + citer(Nommage.LIAISON_SOURCE) + " FROM "
                + citer(Nommage.tableDeLiaison(requete.entite(), relation)) + " WHERE " + citer(Nommage.LIAISON_CIBLE) + " = CAST(? AS uuid))").avec(uuid);
    }

    /**
     * Condition sur une requête de l'entité visée par une relation à plusieurs-plusieurs : « cet
     * enregistrement est désigné par l'enregistrement de cet identifiant ».
     */
    public Fragment designePar(Requete requete, Entite porteuse, Membre relation, Object idSource) {
        UUID uuid = Identifiants.uuid(idSource);
        if (uuid == null) {
            return Fragment.FAUX;
        }
        return Fragment.de(requete.colonne(Nommage.ID) + " IN (SELECT " + citer(Nommage.LIAISON_CIBLE) + " FROM "
                + citer(Nommage.tableDeLiaison(porteuse, relation)) + " WHERE " + citer(Nommage.LIAISON_SOURCE) + " = CAST(? AS uuid))").avec(uuid);
    }

    /**
     * Identifiants d'une structure et de toutes celles qui en dépendent par la relation {@code parent} de son
     * entité (docs/conception-cloisonnement.md, « Calcul de la portée ») : calcul en base par {@code WITH RECURSIVE}.
     * L'union (et non {@code UNION ALL}) s'arrête d'elle-même sur une boucle des données ; les enregistrements
     * supprimés logiquement n'en font pas partie. Vide si la racine n'existe pas (ou est supprimée).
     */
    public Set<String> descendants(Entite entite, Membre parent, Object racine) {
        UUID uuid = Identifiants.uuid(racine);
        if (uuid == null) {
            return Set.of();
        }
        String table = citer(Nommage.table(entite));
        String id = citer(Nommage.ID);
        String vivant = entite.comportements().suppressionLogique() ? " AND NOT t." + citer(Nommage.SUPPRIME) : "";
        String sql = "WITH RECURSIVE arbre(id) AS (SELECT t." + id + " FROM " + table + " t WHERE t." + id + " = ?" + vivant
                + " UNION SELECT t." + id + " FROM " + table + " t JOIN arbre a ON t." + citer(Nommage.colonne(parent)) + " = a.id" + vivant
                + ") SELECT id FROM arbre";
        return new LinkedHashSet<>(jdbc.queryForList(sql, String.class, uuid));
    }

    /**
     * Requête du sous-arbre d'une structure, pour la portée d'un rôle (docs/conception-cloisonnement.md, décision 10) :
     * la structure donnée (vivante ou non, comme le rattachement qui la désigne) et la fermeture, par {@code parent},
     * des structures vivantes qui en dépendent ; l'union s'arrête d'elle-même sur une boucle. Un seul paramètre, la
     * racine ({@code uuid}). Sert à la condition SQL d'une liste ({@link #dansLeSousArbre}) et à l'ensemble calculé pour
     * un enregistrement ({@link #sousArbre}).
     */
    private static String requeteDuSousArbre(Entite entite, Membre parent) {
        String table = citer(Nommage.table(entite));
        String id = citer(Nommage.ID);
        String vivant = entite.comportements().suppressionLogique() ? " WHERE NOT c." + citer(Nommage.SUPPRIME) : "";
        return "WITH RECURSIVE sous_arbre(id) AS (SELECT CAST(? AS uuid) UNION SELECT c." + id + " FROM " + table + " c JOIN sous_arbre d ON c."
                + citer(Nommage.colonne(parent)) + " = d.id" + vivant + ") SELECT id FROM sous_arbre";
    }

    /**
     * Identifiants du sous-arbre d'une structure (portée {@code descendants} et {@code { level }}) : la racine et les
     * structures vivantes qui en dépendent, calculés en base par {@code WITH RECURSIVE} ; vide si la racine n'est pas un
     * identifiant.
     */
    public Set<String> sousArbre(Entite entite, Membre parent, Object racine) {
        UUID uuid = Identifiants.uuid(racine);
        if (uuid == null) {
            return Set.of();
        }
        return new LinkedHashSet<>(jdbc.queryForList(requeteDuSousArbre(entite, parent), String.class, uuid));
    }

    /**
     * Condition SQL « la colonne désigne une structure du sous-arbre de la racine » (liste et agrégat d'une entité
     * cloisonnée, docs/conception-cloisonnement.md, section 7) : {@code colonne IN (WITH RECURSIVE …)}, calculée par la
     * base à chaque requête ; fausse si la racine n'est pas un identifiant. Une colonne vide n'est jamais retenue.
     */
    public Fragment dansLeSousArbre(String colonne, Entite entite, Membre parent, Object racine) {
        UUID uuid = Identifiants.uuid(racine);
        if (uuid == null) {
            return Fragment.FAUX;
        }
        return Fragment.de(colonne + " IN (" + requeteDuSousArbre(entite, parent) + ")").avec(uuid);
    }

    /**
     * Premier ancêtre d'un niveau donné d'une structure, elle-même comprise (portée {@code { level }}) : remontée par
     * {@code parent} en {@code WITH RECURSIVE}, sur les structures vivantes seulement, arrêtée au premier niveau trouvé,
     * à une racine, à un parent inconnu ou supprimé, et sur une boucle (union). {@code null} s'il n'y en a pas.
     */
    public String ancetreDeNiveau(Entite entite, Membre parent, Membre niveau, Object depart, String code) {
        UUID uuid = Identifiants.uuid(depart);
        if (uuid == null || niveau == null || code == null) {
            return null;
        }
        String table = citer(Nommage.table(entite));
        String id = citer(Nommage.ID);
        String p = citer(Nommage.colonne(parent));
        String n = citer(Nommage.colonne(niveau));
        String vivant = entite.comportements().suppressionLogique() ? " AND NOT t." + citer(Nommage.SUPPRIME) : "";
        String sql = "WITH RECURSIVE montee(id, parent, niveau) AS (SELECT t." + id + ", t." + p + ", CAST(t." + n + " AS text) FROM " + table
                + " t WHERE t." + id + " = ?" + vivant + " UNION SELECT t." + id + ", t." + p + ", CAST(t." + n + " AS text) FROM " + table
                + " t JOIN montee m ON t." + id + " = m.parent WHERE m.niveau IS DISTINCT FROM CAST(? AS text)" + vivant
                + ") SELECT CAST(id AS text) FROM montee WHERE niveau = CAST(? AS text) LIMIT 1";
        List<String> trouves = jdbc.queryForList(sql, String.class, uuid, code, code);
        return trouves.isEmpty() ? null : trouves.get(0);
    }

    // ---------------------------------------------------------------- écriture

    public void inserer(Entite entite, Map<String, Object> enr) {
        Unite ouverte = uniteExigee();
        Table table = table(entite);
        Map<String, Object> colonnes = colonnes(table, enr, null);
        String sql = "INSERT INTO " + citer(table.nom()) + " ("
                + colonnes.keySet().stream().map(Nommage::citer).collect(Collectors.joining(", ")) + ") VALUES ("
                + colonnes.keySet().stream().map(c -> "?").collect(Collectors.joining(", ")) + ")";
        jdbc.update(sql, colonnes.values().toArray());
        ecrireLiaisons(table, enr, false);
        retenir(ouverte, entite, enr);
    }

    /**
     * Remplace un enregistrement par une copie modifiée, dont la version suit celle qui a été lue. S'il a changé entre-temps,
     * rien n'est écrit : l'écraser perdrait la saisie d'une autre personne, ou ce que vient d'écrire une action.
     */
    public void remplacer(Entite entite, Map<String, Object> enr) {
        Unite ouverte = uniteExigee();
        Table table = table(entite);
        Map<String, Object> colonnes = colonnes(table, enr, ouverte.parIdentifiant.get(entite.ref() + "/" + enr.get(ID)));
        Object id = colonnes.remove(Nommage.ID);
        String sql = "UPDATE " + citer(table.nom()) + " SET "
                + colonnes.keySet().stream().map(c -> citer(c) + " = ?").collect(Collectors.joining(", ")) + " WHERE " + citer(Nommage.ID) + " = ? AND "
                + citer(Nommage.VERSION) + " = ?";
        List<Object> parametres = new ArrayList<>(colonnes.values());
        parametres.add(id);
        parametres.add(((Number) enr.get(VERSION)).intValue() - 1);
        if (jdbc.update(sql, parametres.toArray()) != 1) {
            throw conflit("enregistrement de " + entite.ref() + " changé ou supprimé entre-temps : " + enr.get(ID));
        }
        ecrireLiaisons(table, enr, true);
        retenir(ouverte, entite, enr);
    }

    /**
     * Efface un enregistrement. Les enregistrements supprimés logiquement qui le désignaient encore s'en
     * détachent (le moteur a vérifié qu'aucun enregistrement vivant ne le désigne).
     */
    public void retirer(Entite entite, Object id) {
        Unite ouverte = uniteExigee();
        UUID uuid = Identifiants.uuid(id);
        if (uuid == null) {
            return;
        }
        for (Entite source : modele.entites().values()) {
            for (Membre relation : source.membres().values()) {
                if (!relation.estRelation() || !entite.ref().equals(relation.cible()) || !modele.porteLaRelation(source, relation)) {
                    continue;
                }
                if (relation.relation() == SorteRelation.MANY_TO_MANY) {
                    jdbc.update("DELETE FROM " + citer(Nommage.tableDeLiaison(source, relation)) + " WHERE " + citer(Nommage.LIAISON_CIBLE) + " = ?", uuid);
                } else if (source.comportements().suppressionLogique()) {
                    String colonne = citer(Nommage.colonne(relation));
                    jdbc.update("UPDATE " + citer(Nommage.table(source)) + " SET " + colonne + " = NULL WHERE " + colonne + " = ? AND "
                            + citer(Nommage.SUPPRIME), uuid);
                }
            }
        }
        jdbc.update("DELETE FROM " + citer(Nommage.table(entite)) + " WHERE " + citer(Nommage.ID) + " = ?", uuid);
        ouverte.oublier();
    }

    private void retenir(Unite ouverte, Entite entite, Map<String, Object> enr) {
        ouverte.oublier();
        ouverte.parIdentifiant.put(entite.ref() + "/" + enr.get(ID), Collections.unmodifiableMap(new LinkedHashMap<>(enr)));
    }

    /** Colonnes à écrire pour un enregistrement (nom → valeur liée), l'identifiant en tête. */
    private Map<String, Object> colonnes(Table table, Map<String, Object> enr, Map<String, Object> avant) {
        Entite entite = table.entite();
        UUID id = Identifiants.uuid(enr.get(ID));
        if (id == null) {
            throw new IllegalArgumentException("identifiant d'enregistrement invalide dans " + entite.ref() + " : " + enr.get(ID));
        }
        boolean supprime = Boolean.TRUE.equals(enr.get(SUPPRIME));
        Map<String, Object> colonnes = new LinkedHashMap<>();
        colonnes.put(Nommage.ID, id);
        colonnes.put(Nommage.VERSION, ((Number) enr.get(VERSION)).intValue());
        if (entite.comportements().suppressionLogique()) {
            colonnes.put(Nommage.SUPPRIME, supprime);
        }
        if (entite.comportements().audit()) {
            Map<?, ?> audit = enr.get(AUDIT) instanceof Map<?, ?> objet ? objet : Map.of();
            colonnes.put(Nommage.CREE_PAR, audit.get("createdBy"));
            colonnes.put(Nommage.CREE_LE, instant(audit.get("createdAt")));
            colonnes.put(Nommage.MODIFIE_PAR, audit.get("updatedBy"));
            colonnes.put(Nommage.MODIFIE_LE, instant(audit.get("updatedAt")));
        }
        for (Membre membre : table.colonnes()) {
            Object valeur = enr.get(membre.nom());
            Object liee = pourColonne(membre, valeur);
            boolean inchangee = avant != null && Objects.equals(avant.get(membre.nom()), valeur);
            if (liee != null && liee != INENREGISTRABLE && membre.unique() && !supprime && !inchangee && dejaPrise(table, membre, liee, id)) {
                liee = INENREGISTRABLE;
            }
            if (liee == INENREGISTRABLE) {
                uniteExigee().vouee = "« " + membre.nom() + " » de " + entite.ref() + " : " + valeur;
                liee = null;
            }
            colonnes.put(Nommage.colonne(membre), liee);
        }
        return colonnes;
    }

    /** Un autre enregistrement vivant porte-t-il déjà cette valeur d'un attribut unique ? */
    private boolean dejaPrise(Table table, Membre membre, Object liee, UUID id) {
        String sql = "SELECT EXISTS (SELECT 1 FROM " + citer(table.nom()) + " WHERE " + citer(Nommage.colonne(membre)) + " = ? AND "
                + citer(Nommage.ID) + " <> ?" + (table.entite().comportements().suppressionLogique() ? " AND NOT " + citer(Nommage.SUPPRIME) : "") + ")";
        return Boolean.TRUE.equals(jdbc.queryForObject(sql, Boolean.class, liee, id));
    }

    private void ecrireLiaisons(Table table, Map<String, Object> enr, boolean remplacer) {
        UUID source = Identifiants.uuid(enr.get(ID));
        for (Membre relation : table.liaisons()) {
            String liaison = citer(Nommage.tableDeLiaison(table.entite(), relation));
            if (remplacer) {
                jdbc.update("DELETE FROM " + liaison + " WHERE " + citer(Nommage.LIAISON_SOURCE) + " = ?", source);
            }
            // Un identifiant qui n'en est pas un, ou répété, n'a pas de ligne : la validation signale le premier cas.
            Set<UUID> cibles = new LinkedHashSet<>();
            if (enr.get(relation.nom()) instanceof List<?> liste) {
                liste.forEach(id -> cibles.add(Identifiants.uuid(id)));
            }
            cibles.remove(null);
            int rang = 0;
            for (UUID cible : cibles) {
                jdbc.update("INSERT INTO " + liaison + " (" + citer(Nommage.LIAISON_SOURCE) + ", " + citer(Nommage.LIAISON_CIBLE) + ", "
                        + citer(Nommage.LIAISON_RANG) + ") VALUES (?, ?, ?)", source, cible, rang++);
            }
        }
    }

    /**
     * Valeur à lier pour la colonne d'un membre ; {@link #INENREGISTRABLE} si elle n'est pas du type de la
     * colonne, ou hors des codes de son énumération.
     */
    private Object pourColonne(Membre membre, Object valeur) {
        if (valeur == null) {
            return null;
        }
        Object liee = switch (TypeSql.de(membre)) {
            case TEXTE -> valeur instanceof String texte && codePermis(membre, texte) ? texte : null;
            case ENTIER -> entier(valeur);
            case DECIMAL -> Nombres.decimal(valeur);
            case BOOLEEN -> valeur instanceof Boolean ? valeur : null;
            case DATE -> Temps.lireDate(valeur);
            case INSTANT -> instant(valeur);
            case HEURE -> Temps.lireHeure(valeur);
            case REFERENCE -> Identifiants.uuid(valeur instanceof Map<?, ?> fichier ? fichier.get(ID) : valeur);
        };
        return liee == null ? INENREGISTRABLE : liee;
    }

    private boolean codePermis(Membre membre, String code) {
        return membre.enumeration() == null || modele.enumerations().get(membre.enumeration()).codes().contains(code);
    }

    private static Long entier(Object valeur) {
        BigDecimal nombre = Nombres.decimal(valeur);
        try {
            return nombre == null ? null : nombre.longValueExact();
        } catch (ArithmeticException e) {
            return null;
        }
    }

    private OffsetDateTime instant(Object valeur) {
        Instant instant = Temps.lireInstant(valeur, fuseau);
        return instant == null ? null : instant.atOffset(ZoneOffset.UTC);
    }

    // ---------------------------------------------------------------- lignes → enregistrements

    private Table table(Entite entite) {
        return tables.computeIfAbsent(entite.ref(), ref -> {
            List<Membre> colonnes = new ArrayList<>();
            List<Membre> liaisons = new ArrayList<>();
            for (Membre membre : entite.membres().values()) {
                if (membre.estCalcule() || (membre.estRelation() && !modele.porteLaRelation(entite, membre))) {
                    continue;
                }
                (membre.relation() == SorteRelation.MANY_TO_MANY ? liaisons : colonnes).add(membre);
            }
            return new Table(entite, Nommage.table(entite), List.copyOf(colonnes), List.copyOf(liaisons));
        });
    }

    private static int nombreDeColonnes(Table table) {
        Entite.Comportements comportements = table.entite().comportements();
        return 2 + (comportements.suppressionLogique() ? 1 : 0) + (comportements.audit() ? 4 : 0) + table.colonnes().size() + table.liaisons().size();
    }

    /** Colonnes lues pour un enregistrement, dans l'ordre que suit {@link #enregistrement}. */
    private static String selection(Table table, String alias) {
        Entite entite = table.entite();
        List<String> colonnes = new ArrayList<>();
        colonnes.add(alias + "." + citer(Nommage.ID));
        colonnes.add(alias + "." + citer(Nommage.VERSION));
        if (entite.comportements().suppressionLogique()) {
            colonnes.add(alias + "." + citer(Nommage.SUPPRIME));
        }
        if (entite.comportements().audit()) {
            for (String audit : List.of(Nommage.CREE_PAR, Nommage.CREE_LE, Nommage.MODIFIE_PAR, Nommage.MODIFIE_LE)) {
                colonnes.add(alias + "." + citer(audit));
            }
        }
        for (Membre membre : table.colonnes()) {
            String colonne = alias + "." + citer(Nommage.colonne(membre));
            colonnes.add(membre.estAttribut() && membre.type().estFichier()
                    ? "(SELECT json_build_object('id', f." + citer(Nommage.ID) + ", 'name', f.\"nom\", 'size', f.\"taille\", 'contentType', f.\"type_contenu\")::text FROM "
                            + citer(Nommage.TABLE_FICHIERS) + " f WHERE f." + citer(Nommage.ID) + " = " + colonne + ")"
                    : colonne);
        }
        for (Membre relation : table.liaisons()) {
            colonnes.add("(SELECT coalesce(json_agg(l." + citer(Nommage.LIAISON_CIBLE) + " ORDER BY l." + citer(Nommage.LIAISON_RANG) + "), '[]')::text FROM "
                    + citer(Nommage.tableDeLiaison(entite, relation)) + " l WHERE l." + citer(Nommage.LIAISON_SOURCE) + " = " + alias + "." + citer(Nommage.ID) + ")");
        }
        return String.join(", ", colonnes);
    }

    private Map<String, Object> enregistrement(Table table, ResultSet ligne) throws SQLException {
        Entite entite = table.entite();
        Map<String, Object> enr = new LinkedHashMap<>();
        int i = 1;
        enr.put(ID, ligne.getString(i++));
        enr.put(VERSION, ligne.getInt(i++));
        enr.put(SUPPRIME, entite.comportements().suppressionLogique() && ligne.getBoolean(i++));
        if (entite.comportements().audit()) {
            Map<String, Object> audit = new LinkedHashMap<>();
            audit.put("createdBy", ligne.getString(i++));
            audit.put("createdAt", lireInstant(ligne, i++));
            audit.put("updatedBy", ligne.getString(i++));
            audit.put("updatedAt", lireInstant(ligne, i++));
            enr.put(AUDIT, Collections.unmodifiableMap(audit));
        }
        for (Membre membre : table.colonnes()) {
            enr.put(membre.nom(), valeur(membre, ligne, i++));
        }
        for (Membre relation : table.liaisons()) {
            enr.put(relation.nom(), Json.lire(ligne.getString(i++)));
        }
        return Collections.unmodifiableMap(enr);
    }

    private static Object valeur(Membre membre, ResultSet ligne, int i) throws SQLException {
        if (membre.estAttribut() && membre.type().estFichier()) {
            String fichier = ligne.getString(i);
            return fichier == null ? null : Json.lire(fichier);
        }
        return switch (TypeSql.de(membre)) {
            case TEXTE, REFERENCE -> ligne.getString(i);
            case ENTIER -> {
                long entier = ligne.getLong(i);
                yield ligne.wasNull() ? null : BigDecimal.valueOf(entier);
            }
            case DECIMAL -> ligne.getBigDecimal(i);
            case BOOLEEN -> {
                boolean booleen = ligne.getBoolean(i);
                yield ligne.wasNull() ? null : booleen;
            }
            case DATE -> {
                LocalDate date = ligne.getObject(i, LocalDate.class);
                yield date == null ? null : Temps.ecrireDate(date);
            }
            case INSTANT -> lireInstant(ligne, i);
            case HEURE -> {
                LocalTime heure = ligne.getObject(i, LocalTime.class);
                yield heure == null ? null : DateTimeFormatter.ISO_LOCAL_TIME.format(heure);
            }
        };
    }

    private static String lireInstant(ResultSet ligne, int i) throws SQLException {
        OffsetDateTime instant = ligne.getObject(i, OffsetDateTime.class);
        return instant == null ? null : Temps.iso(instant.toInstant());
    }

    // ---------------------------------------------------------------- fichiers

    /** Valeur d'un attribut de type fichier ({@code id, name, size, contentType}) ; {@code null} si le fichier est inconnu. */
    public Map<String, Object> fichier(Object id) {
        Fichier fichier = lireFichier(id, false);
        return fichier == null ? null : valeurDeFichier(fichier);
    }

    /** Fichier sans son contenu (marques comprises) ; {@code null} s'il est inconnu. */
    public Fichier descriptionDuFichier(Object id) {
        return lireFichier(id, false);
    }

    /** Valeur d'un attribut de type fichier : {@code id, name, size, contentType}. */
    public static Map<String, Object> valeurDeFichier(Fichier fichier) {
        Map<String, Object> valeur = new LinkedHashMap<>();
        valeur.put("id", fichier.id());
        valeur.put("name", fichier.nom());
        valeur.put("size", fichier.taille());
        valeur.put("contentType", fichier.typeDeContenu());
        return valeur;
    }

    /** Fichier déposé, avec son contenu ; {@code null} s'il est inconnu. */
    public Fichier contenuDuFichier(Object id) {
        return lireFichier(id, true);
    }

    private Fichier lireFichier(Object id, boolean avecContenu) {
        UUID uuid = Identifiants.uuid(id);
        if (uuid == null) {
            return null;
        }
        String sql = "SELECT \"nom\", \"type_contenu\", \"taille\", \"depose_par\", " + (avecContenu ? "\"contenu\"" : "NULL")
                + ", \"specimen\", \"produit_document\", \"produit_enregistrement\", \"produit_sha256\", \"produit_code\" FROM "
                + citer(Nommage.TABLE_FICHIERS) + " WHERE " + citer(Nommage.ID) + " = ?";
        return jdbc.query(sql, ligne -> ligne.next() ? fichierLu(ligne, uuid.toString(), avecContenu) : null, uuid);
    }

    private Fichier fichierLu(ResultSet ligne, String id, boolean avecContenu) throws SQLException {
        String document = ligne.getString(7);
        return new Fichier(id, ligne.getString(1), ligne.getString(2), ligne.getLong(3),
                avecContenu ? fichiers.lire(id, ligne.getBytes(5)) : null, ligne.getString(4), ligne.getBoolean(6),
                document == null ? null : new Production(document, ligne.getString(8), ligne.getString(9), ligne.getString(10)));
    }

    /**
     * Document figé qui porte ce code de vérification (normalisé), sans son contenu ; {@code null} s'il n'y en a pas.
     * Le plus ancien d'abord, si deux codes se confondaient.
     */
    public Fichier fichierProduit(String code) {
        String sql = "SELECT \"nom\", \"type_contenu\", \"taille\", \"depose_par\", NULL, \"specimen\", \"produit_document\", "
                + "\"produit_enregistrement\", \"produit_sha256\", \"produit_code\", " + citer(Nommage.ID) + "::text, \"depose_le\" FROM "
                + citer(Nommage.TABLE_FICHIERS) + " WHERE \"produit_code\" = ? ORDER BY \"depose_le\", " + citer(Nommage.ID) + " LIMIT 1";
        return jdbc.query(sql, ligne -> ligne.next() ? fichierLu(ligne, ligne.getString(11), false) : null, code);
    }

    /** Instant de dépôt (ou de production) d'un fichier, ISO ; {@code null} s'il est inconnu. */
    public String deposeLe(Object id) {
        UUID uuid = Identifiants.uuid(id);
        if (uuid == null) {
            return null;
        }
        return jdbc.query("SELECT \"depose_le\" FROM " + citer(Nommage.TABLE_FICHIERS) + " WHERE " + citer(Nommage.ID) + " = ?",
                ligne -> ligne.next() ? lireInstant(ligne, 1) : null, uuid);
    }

    /**
     * Pose la marque spécimen sur un fichier (docs/execution.md, « Spécimens de signature »), dans la transaction de
     * l'écriture ou du chargement qui en fait la valeur d'un attribut renderOnly ; elle n'est jamais retirée.
     */
    public void marquerSpecimen(Object id) {
        jdbc.update("UPDATE " + citer(Nommage.TABLE_FICHIERS) + " SET \"specimen\" = true WHERE " + citer(Nommage.ID) + " = ? AND NOT \"specimen\"",
                Identifiants.uuid(id));
    }

    /**
     * Vrai si ce fichier est la valeur d'un attribut fichier ou image d'un enregistrement vivant, ailleurs que dans
     * l'attribut {@code membre} de l'enregistrement {@code enregistrement} de {@code entite} ({@code null} : un
     * enregistrement nouveau, qui ne porte encore rien). Garde d'un spécimen de signature (docs/execution.md,
     * « Spécimens de signature ») : un fichier déjà porté par un autre attribut ne peut pas en devenir un.
     */
    public boolean fichierPorteAilleurs(Object fichier, Entite entite, Membre membre, Object enregistrement) {
        for (Entite e : modele.entites().values()) {
            for (Membre m : e.membres().values()) {
                if (!m.estAttribut() || m.estCalcule() || !m.type().estFichier()) {
                    continue;
                }
                Requete requete = new Requete(modele, e);
                requete.si(vaut(requete, m, fichier));
                if (e.ref().equals(entite.ref()) && m.nom().equals(membre.nom()) && enregistrement != null) {
                    requete.si(autreQue(requete, enregistrement));
                }
                if (compter(requete) > 0) {
                    return true;
                }
            }
        }
        return false;
    }

    /** Où vit le contenu des fichiers. */
    public StockageFichiers fichiers() {
        return fichiers;
    }

    /**
     * Range un fichier déposé ou produit (sa marque de document figé et sa marque spécimen comprises). Dans un
     * {@link #essayer} (validation à blanc d'une transition qui produit un document, par exemple), le contenu va dans
     * la colonne {@code contenu} quel que soit le stockage : il est annulé avec la ligne, au lieu de laisser à chaque
     * essai un fichier orphelin dans le dossier des fichiers.
     */
    public void deposerFichier(Fichier fichier, Instant instant) {
        Production p = fichier.production();
        Unite ouverte = unite.get();
        byte[] colonne = ouverte != null && ouverte.essais > 0 ? fichier.contenu() : fichiers.ranger(fichier.id(), fichier.contenu());
        jdbc.update("INSERT INTO " + citer(Nommage.TABLE_FICHIERS) + " (" + citer(Nommage.ID)
                + ", \"nom\", \"type_contenu\", \"taille\", \"contenu\", \"depose_par\", \"depose_le\", \"specimen\", \"produit_document\", "
                + "\"produit_enregistrement\", \"produit_sha256\", \"produit_code\") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                Identifiants.uuid(fichier.id()), fichier.nom(), fichier.typeDeContenu(), fichier.taille(), colonne,
                fichier.deposePar(),
                instant.atOffset(ZoneOffset.UTC), fichier.specimen(), p == null ? null : p.document(), p == null ? null : p.enregistrement(),
                p == null ? null : p.sha256(), p == null ? null : p.code());
    }

    // ---------------------------------------------------------------- schéma

    /**
     * Vrai si une table de ce nom est visible par le chemin de recherche de la connexion (là où
     * {@link #recreerSchema} supprimerait les tables du modèle).
     */
    public boolean tableVisible(String nom) {
        return Boolean.TRUE.equals(jdbc.queryForObject("SELECT to_regclass(?::text) IS NOT NULL", Boolean.class, citer(nom)));
    }

    /** Crée le schéma de l'application ; s'il existe déjà, il est d'abord supprimé (mode essai). */
    public void recreerSchema() {
        SchemaSql.suppression(modele).forEach(jdbc::execute);
        SchemaSql.instructions(modele).forEach(jdbc::execute);
    }

    /** Refuse une base dont le schéma n'est pas celui du modèle (mode essai, base gardée après une mise à jour). */
    public void exigerConforme() {
        List<String> ecarts = defar.socle.migrations.VerificationDeLaBase.verifier(jdbc, Schema.de(modele)).ecarts();
        if (!ecarts.isEmpty()) {
            throw new IllegalStateException("La base mise à jour ne correspond pas au modèle :\n  - " + String.join("\n  - ", ecarts));
        }
    }

    /**
     * Avance le compteur d'une référence séquentielle (attribut « module:Entité.attribut », période) et rend son
     * nouveau rang : {@code INSERT … ON CONFLICT DO UPDATE … RETURNING}, dans la transaction de l'acte. La ligne reste
     * verrouillée jusqu'à la fin de cette transaction : deux attributions concurrentes se suivent (n, puis n + 1), et
     * une transaction annulée (refus, validation à blanc) ne consomme aucun numéro.
     */
    public long avancerCompteur(String attribut, String periode) {
        String table = citer(Nommage.TABLE_COMPTEURS);
        Long valeur = jdbc.queryForObject("INSERT INTO " + table + " (\"attribut\", \"periode\", \"valeur\") VALUES (?, ?, 1)"
                + " ON CONFLICT (\"attribut\", \"periode\") DO UPDATE SET \"valeur\" = " + table + ".\"valeur\" + 1 RETURNING \"valeur\"",
                Long.class, attribut, periode);
        return valeur;
    }

    /**
     * Porte le compteur d'une référence séquentielle au rang d'une ligne chargée, s'il est plus grand
     * ({@code valeur = max(valeur, n)}, docs/execution.md, « Références séquentielles », chargement).
     */
    public void porterCompteur(String attribut, String periode, long n) {
        porterCompteur(jdbc, attribut, periode, n);
    }

    /** Même portage, sur une base donnée (portage des compteurs au démarrage, {@code CompteursAuDemarrage}). */
    public static void porterCompteur(JdbcTemplate jdbc, String attribut, String periode, long n) {
        String table = citer(Nommage.TABLE_COMPTEURS);
        jdbc.update("INSERT INTO " + table + " (\"attribut\", \"periode\", \"valeur\") VALUES (?, ?, ?)"
                + " ON CONFLICT (\"attribut\", \"periode\") DO UPDATE SET \"valeur\" = GREATEST(" + table + ".\"valeur\", EXCLUDED.\"valeur\")",
                attribut, periode, n);
    }

    /** Vide toutes les tables et remet l'ordre de création à zéro (mode essai). */
    public void vider() {
        jdbc.execute("TRUNCATE " + SchemaSql.tables(modele).stream().map(Nommage::citer).collect(Collectors.joining(", ")));
        jdbc.execute("ALTER SEQUENCE " + citer(Nommage.SEQUENCE_ORDRE) + " RESTART");
        Unite ouverte = unite.get();
        if (ouverte != null) {
            ouverte.oublier();
            ouverte.constantes.clear();
        }
    }
}
