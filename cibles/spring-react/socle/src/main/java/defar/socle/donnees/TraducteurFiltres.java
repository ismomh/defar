package defar.socle.donnees;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

import defar.socle.donnees.Jointures.Etape;
import defar.socle.donnees.TypeSql.Nature;
import defar.socle.expressions.Contexte;
import defar.socle.expressions.Evaluateur;
import defar.socle.expressions.Expression;
import defar.socle.expressions.Operateurs;
import defar.socle.expressions.SousEnsembleTraduisible;
import defar.socle.expressions.Temps;
import defar.socle.expressions.Valeurs;
import defar.socle.json.Nombres;
import defar.socle.modele.Entite;
import defar.socle.modele.Membre;
import defar.socle.modele.Regle;
import defar.socle.modele.Usage;

/**
 * Traduit un filtre en condition SQL PostgreSQL paramétrée, pour une entité du modèle. Le filtre se
 * limite au « sous-ensemble traduisible en requête » de docs/expressions.md ; tout le reste est refusé
 * ({@link ErreurFiltre}). La condition retient exactement les enregistrements que retient l'évaluateur
 * en mémoire : les vecteurs {@code tests/vecteurs/filtres.json} lient les deux.
 *
 * <p>Principes :
 * <ul>
 * <li>toute valeur est un paramètre lié, converti vers le type de la colonne ({@code CAST(? AS …)}) ;
 * une constante qui n'est pas de la nature de la colonne ne lui est jamais égale ni comparable (pas de
 * conversion) ;</li>
 * <li>{@code today}, {@code now}, {@code currentUser}, {@code hasRole} et {@code setting} (valeur courante d'un
 * paramètre applicatif, lue dans le contexte) sont évalués avant la requête : leur valeur est liée ;</li>
 * <li>un chemin à travers des relations devient des jointures externes ({@link Jointures}) ;</li>
 * <li>chaque condition est vraie exactement quand l'expression l'est ; la négation s'écrit
 * {@code IS NOT TRUE} ({@link Fragment#non()}), ce qui garde les enregistrements dont une valeur est
 * vide ; l'égalité de deux colonnes s'écrit {@code IS NOT DISTINCT FROM} (deux valeurs vides sont
 * égales) ;</li>
 * <li>les textes se comparent dans l'ordre des points de code ({@code COLLATE "C"}) ; la recherche d'une
 * sous-chaîne ignore la casse comme {@code toLowerCase} de JavaScript ({@link TexteCalcule#contient}).</li>
 * </ul>
 *
 * <p>Limites assumées, refusées plutôt que mal traduites : attribut calculé, relation vers plusieurs
 * enregistrements, règle « à implémenter » qui n'est pas un filtre. Une colonne de texte ne s'ordonne
 * qu'avec un texte ordinaire (pas avec une constante qui a la forme d'une date ou d'une heure).
 */
public final class TraducteurFiltres {

    /** Garde contre des règles qui s'appellent en rond. */
    private static final int PROFONDEUR_MAXIMALE = 16;

    private final FiltresDeRegle filtresDeRegle;

    public TraducteurFiltres(FiltresDeRegle filtresDeRegle) {
        this.filtresDeRegle = filtresDeRegle;
    }

    /**
     * Condition SQL d'un filtre.
     *
     * @param filtre    le filtre
     * @param jointures tables de la requête : la traduction y ajoute les jointures dont elle a besoin
     * @param contexte  horloge, fuseau, utilisateur et règles : ce qui s'évalue avant la requête
     */
    public Fragment traduire(Filtre filtre, Jointures jointures, Contexte contexte) {
        return new Traduction(jointures, contexte.avecDonnees(Map.of())).filtre(filtre, 0);
    }

    /**
     * Colonne au bout d'un chemin d'attributs et de relations vers un enregistrement (« salle.nom »), pour
     * le tri et la recherche d'une liste ; mêmes refus que dans un filtre.
     */
    public Colonne colonne(String chemin, Jointures jointures) {
        return new Traduction(jointures, null).chemin(jointures.racine(), chemin.split("\\.", -1), 0);
    }

    // ---------------------------------------------------------------- opérandes

    /** Ce que compare une condition : une colonne de la requête, ou une valeur connue avant la requête. */
    public sealed interface Operande {
    }

    /**
     * Colonne de la requête.
     *
     * @param sql      la colonne, qualifiée par l'alias de sa table
     * @param nature   nature de ses valeurs
     * @param depuis   table qui porte la colonne
     * @param relation relation que la colonne enregistre, ou {@code null} : elle permet de poursuivre le chemin
     */
    public record Colonne(String sql, Nature nature, Etape depuis, Membre relation) implements Operande {
    }

    public record Constante(Object valeur) implements Operande {
    }

    /** Traduction d'un filtre : une par appel, elle porte les tables de la requête et le contexte. */
    private final class Traduction {

        private final Jointures jointures;
        private final Contexte contexte;

        Traduction(Jointures jointures, Contexte contexte) {
            this.jointures = jointures;
            this.contexte = contexte;
        }

        Fragment filtre(Filtre filtre, int profondeur) {
            return switch (filtre) {
                case Filtre.Tout tout -> Fragment.VRAI;
                case Filtre.Rien rien -> Fragment.FAUX;
                case Filtre.Expr e -> {
                    e.expr().verifier();
                    List<SousEnsembleTraduisible.Hors> hors = SousEnsembleTraduisible.operateursNonTraduisibles(e.expr().arbre());
                    if (!hors.isEmpty()) {
                        throw new ErreurFiltre("« " + hors.get(0).op() + " » ne peut pas servir dans le filtre d'une liste (docs/expressions.md)");
                    }
                    Map<String, Operande> portee = new LinkedHashMap<>();
                    e.params().forEach((nom, valeur) -> portee.put(nom, new Constante(valeur)));
                    yield condition(e.expr().arbre(), portee, profondeur);
                }
            };
        }

        // ------------------------------------------------------------ conditions

        /** Condition vraie exactement quand l'expression est vraie au sens de la spécification. */
        Fragment condition(Object expr, Map<String, Operande> portee, int profondeur) {
            if (!Valeurs.estOperation(expr)) {
                return Fragment.de(Valeurs.estVrai(expr));
            }
            String op = Valeurs.operateur(expr);
            List<?> args = Operateurs.arguments(Valeurs.brut(expr));
            if (op.equals(Operateurs.REGLE)) {
                return regle(args, portee, profondeur);
            }
            if (op.equals("var") || op.equals(Operateurs.PARAMETRE) || Operateurs.PLATEFORME.containsKey(op)) {
                return verite(operande(expr, portee));
            }
            Evaluateur.controlerArite(op, args.size(), List.of());
            return switch (op) {
                case "and" -> Fragment.et(conditions(args, portee, profondeur));
                case "or" -> Fragment.ou(conditions(args, portee, profondeur));
                case "!" -> condition(args.get(0), portee, profondeur).non();
                case "!!" -> condition(args.get(0), portee, profondeur);
                case "==", "===" -> egalite(operande(args.get(0), portee), operande(args.get(1), portee));
                case "!=", "!==" -> egalite(operande(args.get(0), portee), operande(args.get(1), portee)).non();
                case "<", "<=", ">", ">=" -> {
                    List<Fragment> comparaisons = new ArrayList<>();
                    for (int i = 1; i < args.size(); i++) {
                        comparaisons.add(comparaison(op, operande(args.get(i - 1), portee), operande(args.get(i), portee)));
                    }
                    yield Fragment.et(comparaisons);
                }
                case "in" -> {
                    Operande cherche = operande(args.get(0), portee);
                    Operande dans = operande(args.get(1), portee);
                    yield dans instanceof Constante c && c.valeur() instanceof List<?> liste ? appartenance(cherche, liste) : sousChaine(cherche, dans);
                }
                default -> throw new ErreurFiltre("« " + op + " » ne peut pas servir dans le filtre d'une liste (docs/expressions.md)");
            };
        }

        private List<Fragment> conditions(List<?> exprs, Map<String, Operande> portee, int profondeur) {
            List<Fragment> conditions = new ArrayList<>(exprs.size());
            for (Object expr : exprs) {
                conditions.add(condition(expr, portee, profondeur));
            }
            return conditions;
        }

        /** Vérité d'une valeur employée seule : sont faux la valeur vide, false, 0 et "". */
        private Fragment verite(Operande operande) {
            if (operande instanceof Constante constante) {
                return Fragment.de(Valeurs.estVrai(constante.valeur()));
            }
            Colonne colonne = (Colonne) operande;
            return switch (colonne.nature()) {
                case BOOLEEN -> Fragment.de(colonne.sql());
                case NOMBRE -> Fragment.de("(" + colonne.sql() + " <> 0)");
                case TEXTE -> Fragment.de("(" + colonne.sql() + " <> '')");
                case DATE, INSTANT, HEURE, REFERENCE -> Fragment.de("(" + colonne.sql() + " IS NOT NULL)");
            };
        }

        private Fragment egalite(Operande x, Operande y) {
            if (x instanceof Constante a && y instanceof Constante b) {
                return Fragment.de(Valeurs.egal(a.valeur(), b.valeur(), contexte.fuseau()));
            }
            if (x instanceof Colonne a && y instanceof Colonne b) {
                // Deux colonnes de natures différentes ne sont égales que si elles sont vides toutes les deux.
                return Fragment.de(a.nature() == b.nature()
                        ? "(" + a.sql() + " IS NOT DISTINCT FROM " + b.sql() + ")"
                        : "(" + a.sql() + " IS NULL AND " + b.sql() + " IS NULL)");
            }
            Colonne colonne = (Colonne) (x instanceof Colonne ? x : y);
            Object valeur = ((Constante) (x instanceof Colonne ? y : x)).valeur();
            if (valeur == null) {
                return Fragment.de("(" + colonne.sql() + " IS NULL)");
            }
            Fragment parametre = parametre(valeur, colonne.nature(), false);
            return parametre == null ? Fragment.FAUX : Fragment.assembler("(", colonne.sql(), " = ", parametre, ")");
        }

        private Fragment comparaison(String op, Operande x, Operande y) {
            if (x instanceof Constante a && y instanceof Constante b) {
                Integer ordre = Valeurs.comparer(a.valeur(), b.valeur(), contexte.fuseau());
                return Fragment.de(ordre != null && accepte(op, ordre));
            }
            Nature nature = ((Colonne) (x instanceof Colonne ? x : y)).nature();
            // Ni les enregistrements ni les booléens ne s'ordonnent.
            if (nature == Nature.REFERENCE || nature == Nature.BOOLEEN) {
                return Fragment.FAUX;
            }
            if (nature == Nature.TEXTE && !(x instanceof Colonne && y instanceof Colonne)) {
                Constante constante = (Constante) (x instanceof Constante ? x : y);
                if (constante.valeur() instanceof String texte && TexteCalcule.avecNul(texte)
                        && Valeurs.nature(texte, contexte.fuseau()) == Valeurs.Nature.CHAINE) {
                    // NUL ne se lie pas (PostgreSQL le refuse dans un texte) et aucune colonne n'en contient. NUL est
                    // le plus petit point de code : pour « préfixe + NUL + suite », une colonne est avant le texte si
                    // elle est avant le préfixe ou lui est égale, après sinon ; rien n'est entre les deux.
                    String prefixe = texte.substring(0, texte.indexOf('\u0000'));
                    boolean colonneAGauche = x instanceof Colonne;
                    boolean colonneAvant = colonneAGauche ? op.startsWith("<") : op.startsWith(">");
                    Colonne colonne = (Colonne) (colonneAGauche ? x : y);
                    return Fragment.assembler("(", colonne.sql(), colonneAvant ? " <= " : " > ",
                            Fragment.de("CAST(? AS text)").avec(prefixe), " COLLATE \"C\")");
                }
            }
            Fragment gauche = terme(x, nature);
            Fragment droite = terme(y, nature);
            if (gauche == null || droite == null) {
                return Fragment.FAUX;
            }
            return Fragment.assembler("(", gauche, " " + op + " ", droite, nature == Nature.TEXTE ? " COLLATE \"C\")" : ")");
        }

        private static boolean accepte(String op, int ordre) {
            return switch (op) {
                case "<" -> ordre < 0;
                case "<=" -> ordre <= 0;
                case ">" -> ordre > 0;
                default -> ordre >= 0;
            };
        }

        /** Terme d'une comparaison d'ordre dans une nature donnée ; {@code null} s'il n'est pas de cette nature. */
        private Fragment terme(Operande operande, Nature nature) {
            if (operande instanceof Colonne colonne) {
                return colonne.nature() == nature ? Fragment.de(colonne.sql()) : null;
            }
            Object valeur = ((Constante) operande).valeur();
            return valeur == null ? null : parametre(valeur, nature, true);
        }

        /** Appartenance à une liste connue avant la requête ; une valeur vide de la liste retient les valeurs vides. */
        private Fragment appartenance(Operande cherche, List<?> liste) {
            if (cherche instanceof Constante constante) {
                return Fragment.de(liste.stream().anyMatch(element -> Valeurs.egal(constante.valeur(), element, contexte.fuseau())));
            }
            Colonne colonne = (Colonne) cherche;
            List<Object> morceaux = new ArrayList<>();
            for (Object element : liste) {
                Fragment parametre = element == null ? null : parametre(element, colonne.nature(), false);
                if (parametre != null) {
                    morceaux.add(morceaux.isEmpty() ? colonne.sql() + " IN (" : ", ");
                    morceaux.add(parametre);
                }
            }
            List<Fragment> termes = new ArrayList<>();
            if (!morceaux.isEmpty()) {
                morceaux.add(")");
                termes.add(Fragment.assembler(morceaux.toArray()));
            }
            if (liste.contains(null)) {
                termes.add(Fragment.de(colonne.sql() + " IS NULL"));
            }
            return Fragment.ou(termes);
        }

        /** Sous-chaîne sans tenir compte de la casse : « cherche » est-il dans le texte « dans » ? */
        private Fragment sousChaine(Operande cherche, Operande dans) {
            if (cherche instanceof Constante a && dans instanceof Constante b) {
                return Fragment.de(a.valeur() instanceof String aiguille && b.valeur() instanceof String botte
                        && botte.toLowerCase(Locale.ROOT).contains(aiguille.toLowerCase(Locale.ROOT)));
            }
            if (cherche instanceof Constante a && a.valeur() instanceof String aiguille && TexteCalcule.avecNul(aiguille)) {
                return Fragment.FAUX; // aucun texte enregistré ne contient NUL (et NUL ne se lie pas)
            }
            Fragment aiguille = texte(cherche);
            if (aiguille == null) {
                return Fragment.FAUX;
            }
            if (dans instanceof Constante b && b.valeur() instanceof String botte && TexteCalcule.avecNul(botte)) {
                // Un texte sans NUL est dans « a NUL b » s'il est dans l'un des morceaux.
                List<Fragment> morceaux = new ArrayList<>();
                for (String morceau : botte.split("\u0000", -1)) {
                    morceaux.add(TexteCalcule.contient(Fragment.de("CAST(? AS text)").avec(morceau), aiguille));
                }
                return Fragment.ou(morceaux);
            }
            Fragment botte = texte(dans);
            if (botte == null) {
                return Fragment.FAUX;
            }
            return TexteCalcule.contient(botte, aiguille);
        }

        /** Opérande d'une recherche de sous-chaîne, ou {@code null} si ce n'est pas un texte. */
        private Fragment texte(Operande operande) {
            if (operande instanceof Colonne colonne) {
                return colonne.nature() == Nature.TEXTE ? Fragment.de(colonne.sql()) : null;
            }
            return ((Constante) operande).valeur() instanceof String texte ? Fragment.de("CAST(? AS text)").avec(texte) : null;
        }

        /**
         * Paramètre lié d'une constante comparée à une colonne d'une nature donnée ; {@code null} si la
         * constante n'est pas de cette nature (elle ne lui est alors ni égale ni comparable).
         *
         * @param ordre comparaison d'ordre : un texte ne s'ordonne alors qu'avec un texte ordinaire
         */
        private Fragment parametre(Object valeur, Nature nature, boolean ordre) {
            Object lie = switch (nature) {
                case NOMBRE -> Nombres.decimal(valeur);
                case BOOLEEN -> valeur instanceof Boolean ? valeur : null;
                case REFERENCE -> Identifiants.uuid(valeur instanceof Map ? Valeurs.identifiant(valeur) : valeur);
                case DATE -> Temps.lireDate(valeur);
                case INSTANT -> {
                    Instant instant = Temps.lireInstant(valeur, contexte.fuseau());
                    yield instant == null ? null : instant.atOffset(ZoneOffset.UTC);
                }
                case HEURE -> Temps.lireHeure(valeur);
                // Un texte avec NUL ne se lie pas et n'est égal à aucune colonne (aucun texte enregistré n'en contient).
                case TEXTE -> valeur instanceof String texte && !TexteCalcule.avecNul(texte)
                        && (!ordre || Valeurs.nature(texte, contexte.fuseau()) == Valeurs.Nature.CHAINE) ? texte : null;
            };
            return lie == null ? null : Fragment.de("CAST(? AS " + nature.sql() + ")").avec(lie);
        }

        // ------------------------------------------------------------ opérandes

        private Operande operande(Object expr, Map<String, Operande> portee) {
            if (Valeurs.estOperation(expr) && Valeurs.operateur(expr).equals("var")) {
                return variable((String) Operateurs.arguments(Valeurs.brut(expr)).get(0), portee);
            }
            if (dependDeLEnregistrement(expr, portee, false)) {
                if (Valeurs.estOperation(expr) && Valeurs.operateur(expr).equals("daysBetween")) {
                    return joursEntre(Operateurs.arguments(Valeurs.brut(expr)), portee);
                }
                throw new ErreurFiltre("un filtre compare des attributs et des valeurs connues avant la requête : « "
                        + Expression.de(expr) + " » n'est ni l'un ni l'autre");
            }
            // Tout ce qui ne lit pas l'enregistrement se calcule avant la requête, avec les paramètres déjà connus.
            Map<String, Object> connus = new LinkedHashMap<>();
            portee.forEach((nom, parametre) -> {
                if (parametre instanceof Constante constante) {
                    connus.put(nom, constante.valeur());
                }
            });
            return new Constante(Evaluateur.evaluer(expr, contexte.avecParams(connus)));
        }

        /** Jours calendaires d'une date à une autre, dont l'une au moins est lue sur l'enregistrement : une colonne calculée, de nature nombre. */
        private Operande joursEntre(List<?> dates, Map<String, Operande> portee) {
            String debut = jour(dates.get(0), portee);
            String fin = jour(dates.get(1), portee);
            return debut == null || fin == null ? new Constante(null)
                    : new Colonne("(" + fin + " - " + debut + ")", Nature.NOMBRE, jointures.racine(), null);
        }

        /** Jour d'une date dans le fuseau de l'application, en SQL ; {@code null} si sa valeur, connue avant la requête, est vide. */
        private String jour(Object expr, Map<String, Operande> portee) {
            Operande operande = operande(expr, portee);
            if (operande instanceof Colonne colonne) {
                return switch (colonne.nature()) {
                    case DATE -> colonne.sql();
                    case INSTANT -> "CAST(" + colonne.sql() + " AT TIME ZONE '" + contexte.fuseau().getId().replace("'", "''") + "' AS date)";
                    default -> throw new ErreurFiltre("« daysBetween » compte les jours entre deux dates : « " + Expression.de(expr) + " » n'en est pas une");
                };
            }
            Object valeur = ((Constante) operande).valeur();
            if (valeur == null) {
                return null;
            }
            LocalDate date = Temps.lireDate(valeur);
            Instant instant = date == null ? Temps.lireInstant(valeur, contexte.fuseau()) : null;
            if (date == null && instant == null) {
                throw new ErreurFiltre("« daysBetween » compte les jours entre deux dates : « " + valeur + " » n'en est pas une");
            }
            // La date vient d'être lue : son écriture ne porte que des chiffres et des tirets.
            return "DATE '" + Temps.ecrireDate(date != null ? date : instant.atZone(contexte.fuseau()).toLocalDate()) + "'";
        }

        /**
         * L'expression lit-elle l'enregistrement filtré ? Oui si elle lit un de ses attributs, un paramètre
         * lié à une colonne, ou appelle une règle. Dans un opérateur de liste, une variable désigne
         * l'élément courant, pas l'enregistrement.
         */
        private boolean dependDeLEnregistrement(Object expr, Map<String, Operande> portee, boolean dansListe) {
            if (expr instanceof List<?> liste) {
                return liste.stream().anyMatch(element -> dependDeLEnregistrement(element, portee, dansListe));
            }
            if (!Valeurs.estOperation(expr)) {
                return false;
            }
            String op = Valeurs.operateur(expr);
            Object brut = Valeurs.brut(expr);
            if (op.equals(Operateurs.REGLE)) {
                return true;
            }
            if (op.equals("var")) {
                List<?> args = Operateurs.arguments(brut);
                String nom = args.isEmpty() || args.get(0) == null ? "" : String.valueOf(args.get(0));
                String premier = nom.split("\\.", -1)[0];
                return portee.containsKey(premier) ? portee.get(premier) instanceof Colonne : !dansListe;
            }
            if (Operateurs.DE_LISTE.contains(op) && brut instanceof List<?> args && !args.isEmpty()) {
                return dependDeLEnregistrement(args.get(0), portee, dansListe) || dependDeLEnregistrement(args.subList(1, args.size()), portee, true);
            }
            return dependDeLEnregistrement(brut, portee, dansListe);
        }

        /** Variable : un paramètre de la règle s'il en existe un de ce nom, sinon un chemin depuis l'entité filtrée. */
        private Operande variable(String nom, Map<String, Operande> portee) {
            String[] segments = nom.split("\\.", -1);
            if (!portee.containsKey(segments[0])) {
                return chemin(jointures.racine(), segments, 0);
            }
            Operande parametre = portee.get(segments[0]);
            if (segments.length == 1) {
                return parametre;
            }
            if (parametre instanceof Constante constante) {
                Object valeur = constante.valeur();
                for (int i = 1; i < segments.length && valeur != null; i++) {
                    valeur = Valeurs.membre(valeur, segments[i]);
                }
                return new Constante(valeur);
            }
            Colonne colonne = (Colonne) parametre;
            // Seule une relation se traverse ; au-delà d'un attribut ordinaire il n'y a rien.
            return colonne.relation() == null ? new Constante(null) : chemin(jointures.suivre(colonne.depuis(), colonne.relation()), segments, 1);
        }

        /** Colonne au bout d'un chemin d'attributs et de relations vers un enregistrement. */
        private Colonne chemin(Etape depart, String[] segments, int debut) {
            Membre rattache = debut == 0 && depart == jointures.racine() ? jointures.membreDesElements(segments[0]) : null;
            if (rattache != null) {
                if (segments.length > 1) {
                    throw new ErreurFiltre("« " + rattache.nom() + " » n'est pas une relation : le chemin ne peut pas la traverser");
                }
                return new Colonne(jointures.colonneDesElements(rattache.nom()), TypeSql.de(rattache).nature(), depart, null);
            }
            Etape etape = depart;
            for (int i = debut; i < segments.length; i++) {
                boolean dernier = i == segments.length - 1;
                Entite entite = etape.entite();
                if (dernier && segments[i].equals(Nommage.ID)) {
                    return new Colonne(etape.colonne(Nommage.ID), Nature.REFERENCE, etape, null);
                }
                Membre membre = entite.membre(segments[i]);
                if (membre == null) {
                    throw new ErreurFiltre("« " + segments[i] + " » n'est pas un attribut de « " + entite.nom() + " »");
                }
                if (membre.estCalcule()) {
                    throw ErreurFiltre.attributCalcule("« " + membre.nom() + " » est un attribut calculé de « " + entite.nom() + " » : il ne peut pas servir dans le filtre d'une liste");
                }
                if (membre.estAttribut()) {
                    if (!dernier) {
                        throw new ErreurFiltre("« " + membre.nom() + " » n'est pas une relation de « " + entite.nom() + " » : le chemin ne peut pas la traverser");
                    }
                    return new Colonne(etape.colonne(Nommage.colonne(membre)), TypeSql.de(membre).nature(), etape, null);
                }
                if (!membre.versUn()) {
                    throw new ErreurFiltre("« " + membre.nom() + " » désigne plusieurs enregistrements : un filtre ne suit que les relations vers un enregistrement");
                }
                boolean portee = filtresDeRegle.modele().porteLaRelation(entite, membre);
                if (dernier && portee) {
                    return new Colonne(etape.colonne(Nommage.colonne(membre)), Nature.REFERENCE, etape, membre);
                }
                etape = jointures.suivre(etape, membre);
                if (dernier) {
                    return new Colonne(etape.colonne(Nommage.ID), Nature.REFERENCE, etape, null);
                }
            }
            throw new ErreurFiltre("le nom d'une variable est vide");
        }

        // ------------------------------------------------------------ règles nommées

        /**
         * Appel d'une règle dans un filtre : la règle est développée sur place, avec ses paramètres (comme
         * {@code appelerRegle} du moteur de référence, qui l'évalue sur chaque enregistrement).
         */
        @SuppressWarnings("unchecked")
        private Fragment regle(List<?> args, Map<String, Operande> portee, int profondeur) {
            Map<String, Operande> params = new LinkedHashMap<>();
            if (args.size() > 1) {
                ((Map<String, Object>) args.get(1)).forEach((nom, expr) -> params.put(nom, operande(expr, portee)));
            }
            return regle((String) args.get(0), params, profondeur + 1);
        }

        /** Règle dont les paramètres sont déjà des opérandes. */
        private Fragment regle(String ref, Map<String, Operande> params, int profondeur) {
            if (profondeur > PROFONDEUR_MAXIMALE) {
                throw new ErreurFiltre("les règles du filtre s'appellent en rond (« " + ref + " »)");
            }
            if (!filtresDeRegle.modele().regles().containsKey(ref)) {
                // Adresse forgée : refus 400 comme la référence (évaluation d'une règle inconnue), pas une erreur interne.
                throw new ErreurFiltre("la règle « " + ref + " » a échoué : règle inconnue : " + ref);
            }
            Regle regle = filtresDeRegle.regle(ref);
            return switch (regle.sorte()) {
                case EXPRESSION -> condition(regle.expr().arbre(), params, profondeur);
                case APPEL -> {
                    // Les paramètres transmis s'évaluent dans la portée de la règle ; un texte est un nom, transmis tel quel.
                    Map<String, Operande> transmis = new LinkedHashMap<>();
                    regle.avec().forEach((nom, valeur) -> transmis.put(nom, valeur instanceof String ? new Constante(valeur) : operande(valeur, params)));
                    yield regle(regle.regleAppelee(), transmis, profondeur + 1);
                }
                case PLATEFORME, A_IMPLEMENTER -> {
                    if (regle.sorte() == Regle.Sorte.A_IMPLEMENTER && regle.usage() != Usage.FILTRE) {
                        throw new ErreurFiltre("la règle « " + ref + " » est à implémenter et n'est pas un filtre : elle ne peut pas servir dans le filtre d'une liste");
                    }
                    // Le filtre est demandé une fois, avant la requête : ses paramètres ne peuvent pas dépendre de l'enregistrement.
                    Map<String, Object> valeurs = new LinkedHashMap<>();
                    params.forEach((nom, operande) -> {
                        if (!(operande instanceof Constante constante)) {
                            throw new ErreurFiltre("la règle « " + ref + " » reçoit dans « " + nom + " » une valeur de l'enregistrement : elle ne peut pas servir dans le filtre d'une liste");
                        }
                        valeurs.put(nom, constante.valeur());
                    });
                    yield filtre(filtresDeRegle.deRegle(ref, valeurs, contexte), profondeur);
                }
            };
        }
    }
}
