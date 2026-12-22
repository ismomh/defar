package defar.socle.moteur;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.text.Collator;
import java.time.Instant;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

import defar.socle.donnees.ErreurFiltre;
import defar.socle.donnees.Filtre;
import defar.socle.donnees.Fragment;
import defar.socle.donnees.Jointures;
import defar.socle.donnees.Magasin;
import defar.socle.donnees.TraducteurFiltres;
import defar.socle.donnees.TypeSql.Nature;
import defar.socle.expressions.ErreurEvaluation;
import defar.socle.expressions.Expression;
import defar.socle.expressions.SousEnsembleTraduisible;
import defar.socle.expressions.Temps;
import defar.socle.expressions.Valeurs;
import defar.socle.json.Json;
import defar.socle.json.Nombres;
import defar.socle.modele.Entite;
import defar.socle.modele.Enumeration;
import defar.socle.modele.Membre;
import defar.socle.modele.NiveauAcces;
import defar.socle.modele.SourceDesEtapes;
import defar.socle.modele.TypeAttribut;
import defar.socle.moteur.Acces.RoleSur;

/**
 * Agrégats (docs/contrat-api.md, « Agrégat ») : regroupements et mesures sur les enregistrements qu'une
 * session voit. Portage de {@code src/execution/agregats.js} : même analyse, mêmes refus, même sémantique
 * (groupes vides à la fin, sommes et moyennes en décimal exact, granularités dans le fuseau de
 * l'application, énumérations dans l'ordre de leur déclaration).
 *
 * <p>Deux chemins de calcul, au même résultat : en SQL ({@code GROUP BY} paramétré, une rangée par groupe)
 * quand aucune colonne ni aucun filtre ne lit d'attribut calculé ; sinon en mémoire, sur les vues des
 * enregistrements retenus (au plus {@link Lecture#LIMITE_EN_MEMOIRE}). Le tri et la limite s'appliquent
 * ensuite aux groupes, avec le comparateur de la référence.
 */
public final class Agregation {

    public static final int LIMITE_MAX = 500;
    public static final int MAX_REGROUPEMENTS = 2;
    public static final int MAX_MESURES = 8;
    private static final String CHEMIN = "[a-z][A-Za-z0-9]*(\\.[a-z][A-Za-z0-9]*)*";
    private static final Pattern RE_REGROUPEMENT = Pattern.compile("^((day|month|year):)?" + CHEMIN + "$");
    private static final Pattern RE_MESURE = Pattern.compile("^(count|(countDistinct|sum|avg|min|max):" + CHEMIN + ")$");
    private static final Set<TypeAttribut> NOMBRES = Set.of(TypeAttribut.INTEGER, TypeAttribut.DECIMAL, TypeAttribut.AMOUNT);
    private static final Set<TypeAttribut> TEMPS = Set.of(TypeAttribut.DATE, TypeAttribut.DATETIME, TypeAttribut.TIME);

    /** Paramètres d'un agrégat reçus par l'API ({@code source}, {@code group}, {@code measure}, {@code sort}, {@code limit}, {@code filter}). */
    public record Parametres(String source, List<String> group, List<String> measure, List<String> sort, String limit, Object filter) {
    }

    /**
     * Colonne analysée.
     *
     * @param fonction    fonction d'une mesure ({@code count}…), {@code null} pour un regroupement
     * @param granularite {@code day}, {@code month}, {@code year} ou {@code null}
     * @param chemin      chemin lu, {@code null} pour {@code count}
     * @param membre      membre au bout du chemin
     */
    record Colonne(String cle, boolean regroupement, String fonction, String granularite, String chemin, Membre membre) {
    }

    record Tri(String cle, int sens) {
    }

    record Analyse(List<Colonne> groupes, List<Colonne> mesures, List<Tri> tri, int limite) {

        List<Colonne> colonnes() {
            List<Colonne> toutes = new ArrayList<>(groupes);
            toutes.addAll(mesures);
            return toutes;
        }
    }

    /** Groupe calculé : valeurs des regroupements (telles que rendues), puis des mesures. */
    private record Rangee(List<Object> groupes, List<Object> mesures, int rang) {
    }

    private final Moteur moteur;

    Agregation(Moteur moteur) {
        this.moteur = moteur;
    }

    // ---------------------------------------------------------------- point d'entrée

    /** Agrégat vu par une session : {@code { entity, columns, rows, total, truncated }}. */
    public Map<String, Object> agreger(Session session, String ref, Parametres params) {
        return agreger(session, ref, params, false);
    }

    /** Agrégat d'un export (docs/conception-rapports.md, décision R3), qui admet plus de groupes que l'API. */
    Map<String, Object> agreger(Session session, String ref, Parametres params, int limiteMax) {
        return agreger(session, ref, params, false, limiteMax);
    }

    /** Refus 403 si la session n'a aucun droit sur l'entité (avant toute lecture de la requête). */
    public void exigerAcces(Session session, String ref) {
        Entite e = moteur.entite(ref);
        if (!session.systeme() && moteur.rolesSur(session, ref).isEmpty()) {
            throw moteur.sansAcces(e);
        }
    }

    /** Même calcul ; {@code enMemoire} force le chemin en mémoire (tests de conformité des deux chemins). */
    Map<String, Object> agreger(Session session, String ref, Parametres params, boolean enMemoire) {
        return agreger(session, ref, params, enMemoire, LIMITE_MAX);
    }

    private Map<String, Object> agreger(Session session, String ref, Parametres params, boolean enMemoire, int limiteMax) {
        Entite e = moteur.entite(ref);
        if (!session.systeme() && moteur.rolesSur(session, ref).isEmpty()) {
            throw moteur.sansAcces(e);
        }
        boolean etapes = surLesEtapes(e, params.source());
        Entite vue = etapes ? SourceDesEtapes.entite(e) : e;
        Analyse analyse = analyser(vue, params.group(), params.measure(), params.sort(), params.limit(), limiteMax);
        Object filtre = params.filter();
        List<String> citesFiltre = filtre == null ? List.of()
                : Validation.variablesDe(filtre).stream().filter(nom -> !nom.equals(Validation.TOUT) && !nom.equals(Magasin.ID)).toList();
        List<String> membres = new ArrayList<>(premiersMembres(analyse.colonnes()));
        citesFiltre.stream().filter(nom -> vue.membre(nom) != null && !vue.membre(nom).cache() && !membres.contains(nom)).forEach(membres::add);
        String illisible = premierIllisible(session, ref, membresLus(membres, etapes));
        if (illisible != null) {
            throw Probleme.interdit("agrégat sur un attribut que vous ne pouvez pas lire partout : " + illisible);
        }
        String suite = suiteIllisible(session, ref, analyse.colonnes());
        if (suite != null) {
            throw Probleme.interdit("agrégat sur un attribut que vous ne pouvez pas lire partout : " + suite);
        }
        if (filtre != null) {
            for (String nom : citesFiltre) {
                if (vue.membre(nom) == null || vue.membre(nom).cache()) {
                    throw Probleme.mauvaiseRequete("filtre : « " + nom + " » n'est pas un attribut de « " + e.nom() + " »");
                }
            }
            for (String chemin : Validation.cheminsDe(filtre)) {
                String premier = chemin.split("\\.", -1)[0];
                if (etapes && SourceDesEtapes.MEMBRES.containsKey(premier)) {
                    if (!chemin.equals(premier)) {
                        throw Probleme.mauvaiseRequete("filtre : « " + premier + " » n'est pas une relation");
                    }
                    continue;
                }
                Moteur.RefusDeChemin refus = moteur.suiteIllisible(session, ref, chemin, true);
                if (refus != null && refus.inconnu()) {
                    throw Probleme.mauvaiseRequete("filtre : « " + refus.membre() + " » n'est pas un attribut de « " + refus.entite() + " »");
                }
                if (refus != null) {
                    throw Probleme.interdit("agrégat sur un attribut que vous ne pouvez pas lire partout : " + refus.chemin());
                }
            }
            List<SousEnsembleTraduisible.Hors> hors = SousEnsembleTraduisible.operateursNonTraduisibles(filtre);
            if (!hors.isEmpty()) {
                throw Probleme.mauvaiseRequete("filtre : « " + hors.get(0).op() + " » ne peut pas servir dans le filtre d'un agrégat (docs/expressions.md)");
            }
            moteur.lecture().controlerReglesCloisonnees(filtre, ref);
        }
        return moteur.transaction(() -> {
            Lecture.Candidats candidats = moteur.lecture().candidats(session, e, filtre, etapes ? moteur.processus().etapesDecidees(ref) : null);
            List<Rangee> rangees = candidats.enMemoire().isEmpty() && !enMemoire ? enSql(session, e, analyse, candidats) : null;
            if (rangees == null) {
                rangees = enMemoire(session, e, analyse, etapes ? vuesDesEtapes(session, e, filtre) : moteur.lecture().vues(session, e, candidats));
            }
            return finir(e, analyse, rangees);
        });
    }

    /** Un composant agrégé est-il calculable pour cette session (entité accessible, colonnes valides et lisibles partout) ? */
    public boolean calculable(Session session, String ref, Map<?, ?> corps) {
        Entite e = moteur.modele.entites().get(ref);
        if (e == null || (!session.systeme() && moteur.rolesSur(session, ref).isEmpty())) {
            return false;
        }
        try {
            Object limite = corps.get("limit");
            boolean etapes = surLesEtapes(e, corps.get("source") == null ? null : String.valueOf(corps.get("source")));
            Analyse analyse = analyser(etapes ? SourceDesEtapes.entite(e) : e, liste(corps.get("group")), liste(corps.get("measure")), liste(corps.get("sort")),
                    limite == null ? null : Moteur.texte(limite));
            return premierIllisible(session, ref, membresLus(premiersMembres(analyse.colonnes()), etapes)) == null && suiteIllisible(session, ref, analyse.colonnes()) == null;
        } catch (Probleme refus) {
            return false;
        }
    }

    /**
     * Un calendrier est-il servi à la session (docs/contrat-api.md, « Calendrier ») ? Il lui faut un rôle sur
     * l'entité ; le premier membre de {@code from} et de {@code to} lisible par chacun de ses rôles sur
     * l'entité (le niveau d'un membre se juge enregistrement par enregistrement : sans cela, des éléments
     * arriveraient sans date) ; {@code lane} lisible selon la règle des listes (premier membre par au moins
     * un rôle, la suite comme « Chemins à travers les relations »). Portage de {@code placable} de {@code meta.js}.
     */
    public boolean placable(Session session, String ref, Map<?, ?> corps) {
        if (ref == null || !moteur.modele.entites().containsKey(ref)) {
            return false;
        }
        if (session.systeme()) {
            return true;
        }
        if (moteur.rolesSur(session, ref).isEmpty()) {
            return false;
        }
        List<String> periode = new ArrayList<>();
        for (String cle : List.of("from", "to")) {
            if (corps.get(cle) instanceof String chemin) {
                periode.add(chemin.split("\\.", -1)[0]);
            }
        }
        if (premierIllisible(session, ref, periode) != null) {
            return false;
        }
        if (corps.get("lane") instanceof String lane) {
            String premier = lane.split("\\.", -1)[0];
            if (moteur.niveauEntite(session, ref, premier) == NiveauAcces.NONE) {
                return false;
            }
            return moteur.suiteIllisible(session, ref, lane, false) == null;
        }
        return true;
    }

    private static List<String> liste(Object valeur) {
        if (valeur == null) {
            return List.of();
        }
        return valeur instanceof List<?> l ? l.stream().map(String::valueOf).toList() : List.of(String.valueOf(valeur));
    }

    // ---------------------------------------------------------------- étapes décidées (source « steps »)

    /** La requête porte-t-elle sur les étapes décidées (docs/contrat-api.md, « Délais par étape ») ? Refus 400 si elle ne le peut pas. */
    private boolean surLesEtapes(Entite e, String source) {
        if (source == null || source.isEmpty()) {
            return false;
        }
        if (!source.equals(SourceDesEtapes.NOM)) {
            throw Probleme.mauvaiseRequete("source : « " + source + " » inconnue, attendu " + SourceDesEtapes.NOM);
        }
        if (moteur.processus().etapesDecidees(e.ref()) == null) {
            throw Probleme.mauvaiseRequete("source : « " + e.nom() + " » n'a pas de circuit d'approbation");
        }
        String ambigu = SourceDesEtapes.membreAmbigu(e);
        if (ambigu != null) {
            throw Probleme.mauvaiseRequete("source : « " + ambigu + " » désigne à la fois un membre de « " + e.nom() + " » et un membre d'une étape");
        }
        return true;
    }

    /** Membres dont le droit de lecture se vérifie : ceux d'une étape se lisent avec l'enregistrement, comme son historique. */
    private static List<String> membresLus(List<String> membres, boolean etapes) {
        return etapes ? membres.stream().filter(nom -> !SourceDesEtapes.MEMBRES.containsKey(nom)).toList() : membres;
    }

    /** Une vue par étape décidée des enregistrements vus : celle de l'enregistrement et les membres de l'étape, si le filtre la retient. */
    private List<Vue> vuesDesEtapes(Session session, Entite e, Object filtre) {
        List<Vue> enregistrements = moteur.lecture().vues(session, e, moteur.lecture().candidats(session, e, null));
        Map<String, List<Map<String, Object>>> etapes = moteur.processus().lireLesEtapesDecidees(e.ref(),
                enregistrements.stream().map(v -> (String) v.get(Magasin.ID)).toList());
        Filtre condition = filtre == null ? null : Filtre.de(Expression.de(filtre), Map.of());
        List<Vue> retenues = new ArrayList<>();
        for (Vue enregistrement : enregistrements) {
            for (Map<String, Object> etape : etapes.getOrDefault((String) enregistrement.get(Magasin.ID), List.of())) {
                Vue vue = new Vue(e.ref());
                enregistrement.keySet().forEach(nom -> vue.paresseux(nom, () -> enregistrement.get(nom)));
                etape.forEach(vue::fixer);
                try {
                    if (condition == null || moteur.satisfait(condition, vue, session)) {
                        retenues.add(vue);
                    }
                } catch (ErreurEvaluation erreur) {
                    throw Lecture.erreurDeFiltre(erreur);
                }
            }
        }
        return retenues;
    }

    // ---------------------------------------------------------------- analyse

    /** Analyse et contrôle une requête contre une entité ; refus 400 sinon (messages de la référence). */
    Analyse analyser(Entite e, List<String> groupes, List<String> mesures, List<String> sort, String limit) {
        return analyser(e, groupes, mesures, sort, limit, LIMITE_MAX);
    }

    private Analyse analyser(Entite e, List<String> groupes, List<String> mesures, List<String> sort, String limit, int limiteMax) {
        if (groupes.size() > MAX_REGROUPEMENTS) {
            throw Probleme.mauvaiseRequete("au plus " + MAX_REGROUPEMENTS + " regroupements (group), pas " + groupes.size());
        }
        if (mesures.isEmpty()) {
            throw Probleme.mauvaiseRequete("au moins une mesure (measure) est attendue");
        }
        if (mesures.size() > MAX_MESURES) {
            throw Probleme.mauvaiseRequete("au plus " + MAX_MESURES + " mesures (measure), pas " + mesures.size());
        }
        List<Colonne> colonnes = new ArrayList<>();
        Set<String> vues = new HashSet<>();
        for (int sorte = 0; sorte < 2; sorte++) {
            boolean regroupement = sorte == 0;
            for (String texte : regroupement ? groupes : mesures) {
                Colonne col = analyserColonne(texte, regroupement);
                if (col == null) {
                    throw Probleme.mauvaiseRequete(regroupement
                            ? "regroupement « " + texte + " » : attendu un chemin, ou day:, month:, year: devant un chemin"
                            : "mesure « " + texte + " » : attendu count, ou countDistinct:, sum:, avg:, min:, max: devant un chemin");
                }
                if (!vues.add(texte)) {
                    throw Probleme.mauvaiseRequete("colonne « " + texte + " » en double");
                }
                colonnes.add(col);
            }
        }
        int limite = limiteMax;
        if (limit != null && !limit.isEmpty()) {
            if (!limit.matches("\\d+") || limit.length() > 9 || Integer.parseInt(limit) < 1 || Integer.parseInt(limit) > limiteMax) {
                throw Probleme.mauvaiseRequete("limit : un entier de 1 à " + limiteMax + " est attendu");
            }
            limite = Integer.parseInt(limit);
        }
        List<Tri> tri = new ArrayList<>();
        for (String t : sort) {
            if (!t.matches("-?\\S+")) {
                throw Probleme.mauvaiseRequete("tri « " + t + " » mal formé");
            }
            tri.add(t.startsWith("-") ? new Tri(t.substring(1), -1) : new Tri(t, 1));
        }
        List<Colonne> analysees = new ArrayList<>();
        for (Colonne col : colonnes) {
            if (col.chemin() == null) {
                analysees.add(col);
                continue;
            }
            Membre dernier = parcourir(e, col);
            String probleme = col.regroupement() ? problemeRegroupement(col, dernier) : problemeMesure(col, dernier);
            if (probleme != null) {
                throw Probleme.mauvaiseRequete(probleme);
            }
            analysees.add(new Colonne(col.cle(), col.regroupement(), col.fonction(), col.granularite(), col.chemin(), dernier));
        }
        for (Tri t : tri) {
            if (analysees.stream().noneMatch(c -> c.cle().equals(t.cle()))) {
                throw Probleme.mauvaiseRequete("tri « " + t.cle() + " » : on trie sur une colonne de group ou de measure ("
                        + String.join(", ", analysees.stream().map(Colonne::cle).toList()) + ")");
            }
        }
        return new Analyse(analysees.stream().filter(Colonne::regroupement).toList(), analysees.stream().filter(c -> !c.regroupement()).toList(), tri, limite);
    }

    static Colonne analyserColonne(String texte, boolean regroupement) {
        if (texte == null) {
            return null;
        }
        if (regroupement) {
            if (!RE_REGROUPEMENT.matcher(texte).matches()) {
                return null;
            }
            int i = texte.indexOf(':');
            return i < 0 ? new Colonne(texte, true, null, null, texte, null) : new Colonne(texte, true, null, texte.substring(0, i), texte.substring(i + 1), null);
        }
        if (!RE_MESURE.matcher(texte).matches()) {
            return null;
        }
        if (texte.equals("count")) {
            return new Colonne(texte, false, "count", null, null, null);
        }
        int i = texte.indexOf(':');
        return new Colonne(texte, false, texte.substring(0, i), null, texte.substring(i + 1), null);
    }

    /** Membre au bout du chemin d'une colonne ; refus si le chemin est inconnu, mène à plusieurs ou traverse un attribut. */
    private Membre parcourir(Entite e, Colonne col) {
        String sorte = col.regroupement() ? "regroupement" : "mesure";
        Entite courante = e;
        String[] segments = col.chemin().split("\\.", -1);
        for (int i = 0; i < segments.length; i++) {
            Membre m = courante.membre(segments[i]);
            if (m == null || m.cache()) {
                throw Probleme.mauvaiseRequete(sorte + " « " + col.cle() + " » : « " + segments[i] + " » n'est ni un attribut ni une relation de « " + courante.nom() + " »");
            }
            if (m.estRelation() && !m.versUn()) {
                throw Probleme.mauvaiseRequete(sorte + " « " + col.cle() + " » : « " + segments[i]
                        + " » mène à plusieurs enregistrements : un agrégat ne traverse que des relations vers un seul enregistrement");
            }
            if (i == segments.length - 1) {
                return m;
            }
            if (!m.estRelation()) {
                throw Probleme.mauvaiseRequete(sorte + " « " + col.cle() + " » : « " + segments[i] + " » est un attribut de « " + courante.nom()
                        + " » : le chemin « " + col.chemin() + " » ne peut pas aller plus loin");
            }
            courante = moteur.modele.entite(m.cible());
        }
        return null;
    }

    private static String nomType(Membre m) {
        if (m.estRelation()) {
            return "une relation";
        }
        if (m.type() == TypeAttribut.TEXT && Boolean.TRUE.equals(m.option("multiline"))) {
            return "un texte long";
        }
        return switch (m.type()) {
            case TEXT -> "un texte";
            case INTEGER -> "un entier";
            case DECIMAL -> "un nombre décimal";
            case AMOUNT -> "un montant";
            case DATE -> "une date";
            case DATETIME -> "une date-heure";
            case TIME -> "une heure";
            case BOOLEAN -> "un booléen";
            case EMAIL -> "une adresse électronique";
            case PHONE -> "un téléphone";
            case URL -> "une adresse web";
            case FILE -> "un fichier";
            case IMAGE -> "une image";
            case ENUM -> "une énumération";
        };
    }

    private static String problemeRegroupement(Colonne col, Membre m) {
        String lib = "« " + (m.libelle() == null ? col.chemin() : m.libelle()) + " »";
        if (col.granularite() != null) {
            if (m.estRelation() || !(m.type() == TypeAttribut.DATE || m.type() == TypeAttribut.DATETIME)) {
                return "regroupement « " + col.cle() + " » : une granularité (" + col.granularite() + ") s'applique à une date ou une date-heure, " + lib + " est " + nomType(m);
            }
            return null;
        }
        if (m.estRelation()) {
            return null;
        }
        if (m.type() == TypeAttribut.DATETIME) {
            return "regroupement « " + col.cle() + " » : une date-heure se regroupe par jour, mois ou année (day:, month:, year:) ; sans granularité, chaque instant ferait un groupe";
        }
        if (m.type() == TypeAttribut.TEXT && Boolean.TRUE.equals(m.option("multiline"))) {
            return "regroupement « " + col.cle() + " » : " + lib + " est un texte long, on ne regroupe pas dessus";
        }
        if (Set.of(TypeAttribut.TEXT, TypeAttribut.EMAIL, TypeAttribut.ENUM, TypeAttribut.BOOLEAN, TypeAttribut.INTEGER, TypeAttribut.DATE).contains(m.type())) {
            return null;
        }
        return "regroupement « " + col.cle() + " » : " + lib + " est " + nomType(m) + ", on ne regroupe pas dessus (texte, énumération, booléen, entier, date, relation)";
    }

    private static String problemeMesure(Colonne col, Membre m) {
        String lib = "« " + (m.libelle() == null ? col.chemin() : m.libelle()) + " »";
        switch (col.fonction()) {
            case "countDistinct" -> {
                if (!m.estRelation() && (m.type().estFichier() || (m.type() == TypeAttribut.TEXT && Boolean.TRUE.equals(m.option("multiline"))))) {
                    return "mesure « " + col.cle() + " » : " + lib + " est " + nomType(m) + ", on n'en compte pas les valeurs distinctes";
                }
                return null;
            }
            case "sum", "avg" -> {
                if (!m.estRelation() && NOMBRES.contains(m.type())) {
                    return null;
                }
                return "mesure « " + col.cle() + " » : " + (col.fonction().equals("sum") ? "une somme" : "une moyenne") + " porte sur un nombre, " + lib + " est " + nomType(m);
            }
            default -> {
                if (!m.estRelation() && (NOMBRES.contains(m.type()) || TEMPS.contains(m.type()))) {
                    return null;
                }
                return "mesure « " + col.cle() + " » : " + (col.fonction().equals("min") ? "un minimum" : "un maximum") + " porte sur un nombre, une date ou une heure, " + lib + " est " + nomType(m);
            }
        }
    }

    /** Premiers membres cités par les colonnes, sans doublon. */
    private static List<String> premiersMembres(List<Colonne> colonnes) {
        Set<String> membres = new LinkedHashSet<>();
        colonnes.stream().filter(c -> c.chemin() != null).forEach(c -> membres.add(c.chemin().split("\\.", -1)[0]));
        return new ArrayList<>(membres);
    }

    /** Suite des chemins des colonnes au-delà du premier membre ({@link Moteur#suiteIllisible}, « lisible partout ») : le premier chemin refusé, ou null. */
    private String suiteIllisible(Session session, String ref, List<Colonne> colonnes) {
        for (Colonne c : colonnes) {
            if (c.chemin() == null) {
                continue;
            }
            Moteur.RefusDeChemin refus = moteur.suiteIllisible(session, ref, c.chemin(), true);
            if (refus != null) {
                return refus.chemin();
            }
        }
        return null;
    }

    /** « Lisible partout » : chaque rôle de la session qui donne accès à l'entité lit le membre. Rend le premier fautif, ou null. */
    private String premierIllisible(Session session, String ref, List<String> membres) {
        if (session.systeme()) {
            return null;
        }
        List<RoleSur> roles = moteur.rolesSur(session, ref);
        for (String nom : membres) {
            for (RoleSur role : roles) {
                if (Acces.niveauDe(role.droits(), nom) == NiveauAcces.NONE) {
                    return nom;
                }
            }
        }
        return null;
    }

    static int echelleDe(Membre m) {
        if (m.type() == TypeAttribut.INTEGER) {
            return 0;
        }
        Object scale = m.option("scale");
        if (scale != null) {
            return Nombres.decimal(scale).intValue();
        }
        return m.type() == TypeAttribut.AMOUNT ? 2 : 0;
    }

    /** Décimales d'une moyenne : deux de plus que l'attribut ; une durée garde les siennes, elle se lit en jours et en heures. */
    private static int decimalesDeMoyenne(Membre m) {
        return echelleDe(m) + (m.option("unit") == null ? 2 : 0);
    }

    // ---------------------------------------------------------------- calcul en SQL

    /** Groupes calculés par la base ; {@code null} si une colonne lit un attribut calculé (repli en mémoire). */
    private List<Rangee> enSql(Session session, Entite e, Analyse analyse, Lecture.Candidats candidats) {
        Jointures jointures = candidats.requete().jointures();
        TraducteurFiltres traducteur = moteur.traducteur(session);
        List<Fragment> expressions = new ArrayList<>();
        List<Nature> natures = new ArrayList<>();
        try {
            for (Colonne g : analyse.groupes()) {
                TraducteurFiltres.Colonne c = traducteur.colonne(g.chemin(), jointures);
                Membre m = g.membre();
                if (m.estRelation()) {
                    expressions.add(Fragment.de("CAST(" + c.sql() + " AS text)"));
                    natures.add(Nature.TEXTE);
                } else if (g.granularite() != null) {
                    String format = switch (g.granularite()) {
                        case "year" -> "YYYY";
                        case "month" -> "YYYY-MM";
                        default -> "YYYY-MM-DD";
                    };
                    expressions.add(m.type() == TypeAttribut.DATETIME
                            ? Fragment.de("to_char(" + c.sql() + " AT TIME ZONE CAST(? AS text), '" + format + "')").avec(moteur.fuseau.getId())
                            : Fragment.de("to_char(" + c.sql() + ", '" + format + "')"));
                    natures.add(Nature.TEXTE);
                } else if (m.type() == TypeAttribut.DATE) {
                    expressions.add(Fragment.de("to_char(" + c.sql() + ", 'YYYY-MM-DD')"));
                    natures.add(Nature.TEXTE);
                } else {
                    expressions.add(Fragment.de(c.sql()));
                    natures.add(m.type() == TypeAttribut.BOOLEAN ? Nature.BOOLEEN : m.type() == TypeAttribut.INTEGER ? Nature.NOMBRE : Nature.TEXTE);
                }
            }
            for (Colonne mesure : analyse.mesures()) {
                if (mesure.fonction().equals("count")) {
                    expressions.add(Fragment.de("COUNT(*)"));
                    natures.add(Nature.NOMBRE);
                    continue;
                }
                TraducteurFiltres.Colonne c = traducteur.colonne(mesure.chemin(), jointures);
                Membre m = mesure.membre();
                switch (mesure.fonction()) {
                    case "countDistinct" -> {
                        expressions.add(Fragment.de("COUNT(DISTINCT " + c.sql() + ")"));
                        natures.add(Nature.NOMBRE);
                    }
                    case "sum" -> {
                        expressions.add(Fragment.de("COALESCE(SUM(" + c.sql() + "), 0)"));
                        natures.add(Nature.NOMBRE);
                    }
                    case "avg" -> {
                        expressions.add(Fragment.de("ROUND(AVG(" + c.sql() + "), " + decimalesDeMoyenne(m) + ")"));
                        natures.add(Nature.NOMBRE);
                    }
                    default -> {
                        String f = mesure.fonction().equals("min") ? "MIN" : "MAX";
                        if (m.type() == TypeAttribut.DATE) {
                            expressions.add(Fragment.de("to_char(" + f + "(" + c.sql() + "), 'YYYY-MM-DD')"));
                            natures.add(Nature.TEXTE);
                        } else if (m.type() == TypeAttribut.DATETIME) {
                            expressions.add(Fragment.de(f + "(" + c.sql() + ")"));
                            natures.add(Nature.INSTANT);
                        } else if (m.type() == TypeAttribut.TIME) {
                            expressions.add(Fragment.de("CAST(" + f + "(" + c.sql() + ") AS text)"));
                            natures.add(Nature.TEXTE);
                        } else {
                            expressions.add(Fragment.de(f + "(" + c.sql() + ")"));
                            natures.add(Nature.NOMBRE);
                        }
                    }
                }
            }
        } catch (ErreurFiltre erreur) {
            if (erreur.surAttributCalcule()) {
                return null;
            }
            throw Probleme.mauvaiseRequete(erreur.getMessage());
        }
        List<Object[]> lues = moteur.magasin.grouper(candidats.requete(), expressions, natures, analyse.groupes().size());
        if (analyse.groupes().isEmpty() && lues.isEmpty()) {
            lues = List.<Object[]>of(new Object[expressions.size()]);
        }
        List<Rangee> rangees = new ArrayList<>();
        int n = analyse.groupes().size();
        for (Object[] lue : lues) {
            List<Object> groupes = new ArrayList<>();
            for (int i = 0; i < n; i++) {
                Colonne g = analyse.groupes().get(i);
                Object v = lue[i];
                if (v != null && g.membre().estRelation()) {
                    Entite cible = moteur.modele.entite(g.membre().cible());
                    Map<String, Object> enr = moteur.magasin.lire(cible, v);
                    v = enr == null ? null : moteur.lecture().lien(cible, enr);
                }
                groupes.add(v);
            }
            List<Object> mesures = new ArrayList<>();
            for (int i = 0; i < analyse.mesures().size(); i++) {
                Colonne mesure = analyse.mesures().get(i);
                Object v = lue[n + i];
                if (mesure.fonction().equals("count") || mesure.fonction().equals("countDistinct")) {
                    v = v == null ? BigDecimal.ZERO : v;
                } else if (mesure.fonction().equals("sum")) {
                    v = arrondir(v == null ? BigDecimal.ZERO : (BigDecimal) v, echelleDe(mesure.membre()));
                } else if (v instanceof String heure && mesure.membre().type() == TypeAttribut.TIME) {
                    v = DateTimeFormatter.ISO_LOCAL_TIME.format(LocalTime.parse(heure));
                }
                mesures.add(v);
            }
            rangees.add(new Rangee(groupes, mesures, rangees.size()));
        }
        return rangees;
    }

    private static BigDecimal arrondir(BigDecimal v, int echelle) {
        return v.setScale(echelle, RoundingMode.HALF_UP);
    }

    // ---------------------------------------------------------------- calcul en mémoire

    private static Object auChemin(Map<?, ?> vue, String chemin) {
        Object x = vue;
        for (String segment : chemin.split("\\.", -1)) {
            if (!(x instanceof Map<?, ?> objet)) {
                return null;
            }
            x = objet.get(segment);
        }
        return x;
    }

    private static Object normaliser(Object v) {
        return Valeurs.estNombre(v) ? Nombres.decimal(v) : v;
    }

    /** Groupes calculés sur les vues des enregistrements retenus (algorithme de la référence, en BigDecimal). */
    private List<Rangee> enMemoire(Session session, Entite e, Analyse analyse, List<Vue> vues) {
        Map<String, List<Object>> valeursDuGroupe = new LinkedHashMap<>();
        Map<String, List<Vue>> lignesDuGroupe = new LinkedHashMap<>();
        for (Vue vue : vues) {
            List<Object> cles = new ArrayList<>();
            List<Object> valeurs = new ArrayList<>();
            for (Colonne g : analyse.groupes()) {
                Object x = auChemin(vue, g.chemin());
                if (x == null) {
                    cles.add(null);
                    valeurs.add(null);
                } else if (g.membre().estRelation()) {
                    Map<?, ?> lie = (Map<?, ?>) x;
                    Map<String, Object> lien = new LinkedHashMap<>();
                    lien.put("id", lie.get("id"));
                    lien.put("_display", lie.get("_display"));
                    cles.add("#" + lie.get("id"));
                    valeurs.add(lien);
                } else if (g.granularite() != null) {
                    String date = g.membre().type() == TypeAttribut.DATETIME
                            ? Temps.dateDansFuseau(Temps.lireInstant(x, moteur.fuseau), moteur.fuseau) : String.valueOf(x).substring(0, 10);
                    String v = switch (g.granularite()) {
                        case "year" -> date.substring(0, 4);
                        case "month" -> date.substring(0, 7);
                        default -> date;
                    };
                    cles.add(v);
                    valeurs.add(v);
                } else {
                    Object v = normaliser(x);
                    cles.add(v);
                    valeurs.add(v);
                }
            }
            String cle = Json.ecrire(cles);
            valeursDuGroupe.putIfAbsent(cle, valeurs);
            lignesDuGroupe.computeIfAbsent(cle, k -> new ArrayList<>()).add(vue);
        }
        if (analyse.groupes().isEmpty() && valeursDuGroupe.isEmpty()) {
            valeursDuGroupe.put("[]", List.of());
            lignesDuGroupe.put("[]", List.of());
        }
        List<Rangee> rangees = new ArrayList<>();
        for (Map.Entry<String, List<Object>> groupe : valeursDuGroupe.entrySet()) {
            List<Vue> lignes = lignesDuGroupe.get(groupe.getKey());
            List<Object> mesures = new ArrayList<>();
            for (Colonne mesure : analyse.mesures()) {
                mesures.add(mesurer(mesure, lignes));
            }
            rangees.add(new Rangee(groupe.getValue(), mesures, rangees.size()));
        }
        return rangees;
    }

    private Object mesurer(Colonne col, List<Vue> lignes) {
        if (col.fonction().equals("count")) {
            return BigDecimal.valueOf(lignes.size());
        }
        Membre m = col.membre();
        List<Object> valeurs = new ArrayList<>();
        for (Vue vue : lignes) {
            Object x = auChemin(vue, col.chemin());
            if (x != null) {
                valeurs.add(x);
            }
        }
        switch (col.fonction()) {
            case "countDistinct" -> {
                Set<String> vus = new HashSet<>();
                for (Object x : valeurs) {
                    if (m.estRelation()) {
                        vus.add("#" + ((Map<?, ?>) x).get("id"));
                    } else if (m.type() == TypeAttribut.DATETIME) {
                        vus.add("@" + Temps.lireInstant(x, moteur.fuseau));
                    } else {
                        vus.add(Json.ecrire(normaliser(x)));
                    }
                }
                return BigDecimal.valueOf(vus.size());
            }
            case "sum", "avg" -> {
                BigDecimal somme = BigDecimal.ZERO;
                for (Object x : valeurs) {
                    somme = somme.add(Nombres.decimal(x));
                }
                int echelle = echelleDe(m);
                if (col.fonction().equals("sum")) {
                    return arrondir(somme, echelle);
                }
                return valeurs.isEmpty() ? null : somme.divide(BigDecimal.valueOf(valeurs.size()), decimalesDeMoyenne(m), RoundingMode.HALF_UP);
            }
            default -> {
                if (valeurs.isEmpty()) {
                    return null;
                }
                Object choisi = normaliser(valeurs.get(0));
                for (Object x : valeurs.subList(1, valeurs.size())) {
                    Object v = normaliser(x);
                    int c = comparerValeurs(m, v, choisi);
                    if (col.fonction().equals("min") ? c < 0 : c > 0) {
                        choisi = v;
                    }
                }
                return choisi;
            }
        }
    }

    private int comparerValeurs(Membre m, Object a, Object b) {
        if (a instanceof BigDecimal x && b instanceof BigDecimal y) {
            return x.compareTo(y);
        }
        if (m.type() == TypeAttribut.DATETIME) {
            Instant x = Temps.lireInstant(a, moteur.fuseau);
            Instant y = Temps.lireInstant(b, moteur.fuseau);
            return x.compareTo(y);
        }
        return Valeurs.comparerTextes(String.valueOf(a), String.valueOf(b));
    }

    // ---------------------------------------------------------------- tri, limite, réponse

    private Map<String, Object> finir(Entite e, Analyse analyse, List<Rangee> rangees) {
        Collator collation = Collator.getInstance(Locale.forLanguageTag(moteur.modele.app().langue()));
        collation.setStrength(Collator.PRIMARY);
        List<Tri> criteres = new ArrayList<>(analyse.tri().isEmpty() ? analyse.groupes().stream().map(g -> new Tri(g.cle(), 1)).toList() : analyse.tri());
        analyse.groupes().forEach(g -> criteres.add(new Tri(g.cle(), 1)));
        List<Colonne> colonnes = analyse.colonnes();
        Comparator<Rangee> ordre = (a, b) -> {
            for (Tri t : criteres) {
                int i = indexDe(colonnes, t.cle());
                Colonne col = colonnes.get(i);
                Object x = valeurDe(a, analyse, i);
                Object y = valeurDe(b, analyse, i);
                if (x == null && y == null) {
                    continue;
                }
                if (x == null) {
                    return 1;
                }
                if (y == null) {
                    return -1;
                }
                int c = comparer(col, x, y, collation);
                if (c != 0) {
                    return c * t.sens();
                }
            }
            return Integer.compare(a.rang(), b.rang());
        };
        List<Rangee> triees = new ArrayList<>(rangees);
        triees.sort(ordre);
        int total = triees.size();
        List<Rangee> rendues = triees.subList(0, Math.min(total, analyse.limite()));
        List<Map<String, Object>> rows = new ArrayList<>();
        for (Rangee r : rendues) {
            Map<String, Object> row = new LinkedHashMap<>();
            for (int i = 0; i < analyse.groupes().size(); i++) {
                row.put(analyse.groupes().get(i).cle(), r.groupes().get(i));
            }
            for (int i = 0; i < analyse.mesures().size(); i++) {
                row.put(analyse.mesures().get(i).cle(), r.mesures().get(i));
            }
            rows.add(row);
        }
        Map<String, Object> sortie = new LinkedHashMap<>();
        sortie.put("entity", e.ref());
        sortie.put("columns", colonnes.stream().map(Agregation::colonneDeReponse).toList());
        sortie.put("rows", rows);
        sortie.put("total", total);
        sortie.put("truncated", total > rendues.size());
        return sortie;
    }

    private static int indexDe(List<Colonne> colonnes, String cle) {
        for (int i = 0; i < colonnes.size(); i++) {
            if (colonnes.get(i).cle().equals(cle)) {
                return i;
            }
        }
        throw new IllegalStateException(cle);
    }

    private static Object valeurDe(Rangee r, Analyse analyse, int i) {
        int n = analyse.groupes().size();
        return i < n ? r.groupes().get(i) : r.mesures().get(i - n);
    }

    private int comparer(Colonne col, Object x, Object y, Collator collation) {
        Membre m = col.membre();
        if (col.regroupement() && m.estRelation()) {
            String a = String.valueOf(((Map<?, ?>) x).get("_display"));
            String b = String.valueOf(((Map<?, ?>) y).get("_display"));
            int c = comparerTextes(a, b, collation);
            return c != 0 ? c : Valeurs.comparerTextes(String.valueOf(((Map<?, ?>) x).get("id")), String.valueOf(((Map<?, ?>) y).get("id")));
        }
        if (col.regroupement() && col.granularite() == null && m.type() == TypeAttribut.ENUM) {
            Enumeration enumeration = moteur.modele.enumerations().get(m.enumeration());
            List<String> codes = enumeration == null ? List.of() : enumeration.codes();
            int a = codes.indexOf(x) < 0 ? Integer.MAX_VALUE : codes.indexOf(x);
            int b = codes.indexOf(y) < 0 ? Integer.MAX_VALUE : codes.indexOf(y);
            return a != b ? Integer.compare(a, b) : Valeurs.comparerTextes(String.valueOf(x), String.valueOf(y));
        }
        if (col.regroupement() && col.granularite() == null && (m.type() == TypeAttribut.TEXT || m.type() == TypeAttribut.EMAIL)) {
            return comparerTextes((String) x, (String) y, collation);
        }
        if (x instanceof BigDecimal a && y instanceof BigDecimal b) {
            return a.compareTo(b);
        }
        if (x instanceof Boolean a && y instanceof Boolean b) {
            return Boolean.compare(a, b);
        }
        if (m != null && !col.regroupement() && m.type() == TypeAttribut.DATETIME) {
            return Temps.lireInstant(x, moteur.fuseau).compareTo(Temps.lireInstant(y, moteur.fuseau));
        }
        return Valeurs.comparerTextes(String.valueOf(x), String.valueOf(y));
    }

    private static int comparerTextes(String a, String b, Collator collation) {
        int c = collation.compare(a, b);
        return c != 0 ? c : Valeurs.comparerTextes(a, b);
    }

    // ---------------------------------------------------------------- colonnes

    private static final Map<String, String> SUFFIXES = Map.of("day", "jour", "month", "mois", "year", "année", "sum", "total", "avg", "moyenne",
            "min", "minimum", "max", "maximum", "countDistinct", "valeurs distinctes");

    /** Description d'une colonne dans la réponse (docs/contrat-api.md, « Agrégat »). */
    static Map<String, Object> colonneDeReponse(Colonne col) {
        Membre m = col.membre();
        Map<String, Object> sortie = new LinkedHashMap<>();
        sortie.put("key", col.cle());
        sortie.put("kind", col.regroupement() ? "group" : "measure");
        if (!col.regroupement()) {
            sortie.put("function", col.fonction());
        }
        if (col.granularite() != null) {
            sortie.put("granularity", col.granularite());
        }
        if (col.chemin() != null) {
            sortie.put("path", col.chemin());
        }
        sortie.put("label", libelleColonne(col, m == null ? null : m.libelle()));
        if (!col.regroupement() && (col.fonction().equals("count") || col.fonction().equals("countDistinct"))) {
            sortie.put("type", "integer");
            return sortie;
        }
        if (col.granularite() != null) {
            sortie.put("type", "text");
            return sortie;
        }
        if (m.estRelation()) {
            sortie.put("type", "relation");
            sortie.put("target", m.cible());
            return sortie;
        }
        boolean moyenne = "avg".equals(col.fonction());
        sortie.put("type", moyenne && m.type() == TypeAttribut.INTEGER ? "decimal" : m.type().code());
        if (m.type() == TypeAttribut.ENUM) {
            sortie.put("enum", m.enumeration());
        }
        if (m.type() == TypeAttribut.AMOUNT && m.option("currency") != null) {
            sortie.put("currency", m.option("currency"));
        }
        if (moyenne) {
            sortie.put("scale", decimalesDeMoyenne(m));
        } else if (m.type() == TypeAttribut.DECIMAL || m.type() == TypeAttribut.AMOUNT) {
            sortie.put("scale", echelleDe(m));
        }
        if (m.option("unit") != null) {
            sortie.put("unit", m.option("unit"));
        }
        return sortie;
    }

    static String libelleColonne(Colonne col, String libelleMembre) {
        if (!col.regroupement() && col.fonction().equals("count")) {
            return "Nombre";
        }
        String[] segments = col.chemin().split("\\.", -1);
        String base = libelleMembre != null ? libelleMembre : segments[segments.length - 1];
        String suffixe = col.granularite() != null ? SUFFIXES.get(col.granularite()) : !col.regroupement() ? SUFFIXES.get(col.fonction()) : null;
        return suffixe == null ? base : base + " (" + suffixe + ")";
    }
}
